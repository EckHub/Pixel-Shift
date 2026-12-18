use super::text;
use std::collections::{BTreeSet, HashMap};
use windows::core::PCWSTR;
use windows::Win32::Devices::Display::*;
use windows::Win32::Graphics::Dxgi::{Common::*, *};
use windows::Win32::Graphics::Gdi::{
    EnumDisplaySettingsExW, DEVMODEW, ENUM_DISPLAY_SETTINGS_FLAGS, ENUM_DISPLAY_SETTINGS_MODE,
};

#[derive(
    Clone, Copy, Debug, Eq, Ord, PartialEq, PartialOrd, serde::Serialize, serde::Deserialize,
)]
pub(crate) struct Mode {
    pub width: u32,
    pub height: u32,
    pub numerator: u32,
    pub denominator: u32,
}

type Modes = BTreeSet<Mode>;

pub(super) fn normalized(width: u32, height: u32, n: u32, d: u32) -> Option<Mode> {
    if width == 0 || height == 0 || d == 0 || n <= d {
        return None;
    }
    let (mut a, mut b) = (n, d);
    while b != 0 {
        (a, b) = (b, a % b);
    }
    Some(Mode {
        width,
        height,
        numerator: n / a,
        denominator: d / a,
    })
}

fn insert(modes: &mut Modes, width: u32, height: u32, n: u32, d: u32) {
    modes.extend(normalized(width, height, n, d));
}

fn dxgi_modes(output: &IDXGIOutput, rotated: bool) -> windows::core::Result<Modes> {
    let format = DXGI_FORMAT_R8G8B8A8_UNORM;
    let flags = DXGI_ENUM_MODES_SCALING | DXGI_ENUM_MODES_INTERLACED;
    let mut count = 0;
    // DXGI supplies the required capacity before writing to the caller's buffer.
    unsafe { output.GetDisplayModeList(format, flags, &mut count, None)? };
    let mut modes = Modes::new();
    if count == 0 {
        return Ok(modes);
    }
    let mut buffer = vec![DXGI_MODE_DESC::default(); count as usize];
    unsafe { output.GetDisplayModeList(format, flags, &mut count, Some(buffer.as_mut_ptr()))? };
    for mode in buffer.into_iter().take(count as usize) {
        let (w, h) = if rotated {
            (mode.Height, mode.Width)
        } else {
            (mode.Width, mode.Height)
        };
        insert(
            &mut modes,
            w,
            h,
            mode.RefreshRate.Numerator,
            mode.RefreshRate.Denominator,
        );
    }
    Ok(modes)
}

fn supplement(modes: &mut Modes, w: u32, h: u32, hz: u32) {
    // GDI exposes integer aliases of DXGI rates as well as driver-specific modes.
    if !modes.iter().any(|m| {
        let rate = m.numerator as f64 / m.denominator as f64;
        m.width == w && m.height == h && (rate.floor() == hz as f64 || rate.round() == hz as f64)
    }) {
        insert(modes, w, h, hz, 1);
    }
}

pub(super) struct Catalog(HashMap<String, Modes>);

impl Catalog {
    pub fn new() -> Self {
        let mut outputs = HashMap::new();
        if let Ok(factory) = unsafe { CreateDXGIFactory1::<IDXGIFactory1>() } {
            for i in 0.. {
                let Ok(adapter) = (unsafe { factory.EnumAdapters1(i) }) else {
                    break;
                };
                for j in 0.. {
                    let Ok(output) = (unsafe { adapter.EnumOutputs(j) }) else {
                        break;
                    };
                    let Ok(desc) = (unsafe { output.GetDesc() }) else {
                        continue;
                    };
                    if !desc.AttachedToDesktop.as_bool() {
                        continue;
                    }
                    let rotated = matches!(
                        desc.Rotation,
                        DXGI_MODE_ROTATION_ROTATE90 | DXGI_MODE_ROTATION_ROTATE270
                    );
                    if let Ok(modes) = dxgi_modes(&output, rotated) {
                        outputs.insert(text(&desc.DeviceName).to_ascii_lowercase(), modes);
                    }
                }
            }
        }
        Self(outputs)
    }

    pub fn for_source(
        &self,
        source: DISPLAYCONFIG_PATH_SOURCE_INFO,
        current: DISPLAYCONFIG_SOURCE_MODE,
        rate: DISPLAYCONFIG_RATIONAL,
    ) -> Vec<Mode> {
        // Use the active path's GDI name, never the enumeration index or monitor model.
        let mut request = DISPLAYCONFIG_SOURCE_DEVICE_NAME {
            header: DISPLAYCONFIG_DEVICE_INFO_HEADER {
                r#type: DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME,
                size: size_of::<DISPLAYCONFIG_SOURCE_DEVICE_NAME>() as u32,
                adapterId: source.adapterId,
                id: source.id,
            },
            ..Default::default()
        };
        if unsafe { DisplayConfigGetDeviceInfo(&raw mut request.header) } != 0 {
            return Vec::new();
        }
        let name = text(&request.viewGdiDeviceName).to_ascii_lowercase();
        if name.is_empty() {
            return Vec::new();
        }
        let mut modes = self.0.get(&name).cloned().unwrap_or_default();
        // Flags zero keeps Windows' monitor filtering. Never request raw adapter modes.
        for index in 0.. {
            let mut info = DEVMODEW {
                dmSize: size_of::<DEVMODEW>() as u16,
                ..Default::default()
            };
            let available = unsafe {
                EnumDisplaySettingsExW(
                    PCWSTR(request.viewGdiDeviceName.as_ptr()),
                    ENUM_DISPLAY_SETTINGS_MODE(index),
                    &mut info,
                    ENUM_DISPLAY_SETTINGS_FLAGS(0),
                )
            };
            if !available.as_bool() {
                break;
            }
            supplement(
                &mut modes,
                info.dmPelsWidth,
                info.dmPelsHeight,
                info.dmDisplayFrequency,
            );
        }
        insert(
            &mut modes,
            current.width,
            current.height,
            rate.Numerator,
            rate.Denominator,
        );
        modes.into_iter().collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_rates_survive_integer_aliases_and_duplicate_formats() {
        let mut modes = Modes::new();
        insert(&mut modes, 1920, 1080, 60000, 1001);
        insert(&mut modes, 1920, 1080, 120000, 2002);
        supplement(&mut modes, 1920, 1080, 59);
        supplement(&mut modes, 1920, 1080, 60);
        assert_eq!(modes.len(), 1);
        insert(&mut modes, 1920, 1080, 60, 1);
        supplement(&mut modes, 1440, 1080, 60);
        assert_eq!(modes.len(), 3);
    }

    #[test]
    fn invalid_size_and_unspecified_frequency_are_ignored() {
        let mut modes = Modes::new();
        insert(&mut modes, 0, 1080, 60, 1);
        insert(&mut modes, 1920, 1080, 60, 0);
        supplement(&mut modes, 1920, 1080, 1);
        assert!(modes.is_empty());
    }
}
