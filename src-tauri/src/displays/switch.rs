use super::{
    configuration,
    modes::{Catalog, Mode},
    read_path, snapshot,
};
use windows::Win32::Devices::Display::*;

#[derive(Clone, Debug, PartialEq, Eq, serde::Deserialize, serde::Serialize)]
pub(crate) struct Target {
    pub monitor: String,
    pub mode: Mode,
}

pub(crate) struct Windows;

impl Windows {
    pub fn current(id: &str) -> Result<Target, String> {
        let mode = snapshot(false)?
            .into_iter()
            .find(|m| m.id == id)
            .ok_or("Hedef monitör bağlı değil.")?
            .current
            .ok_or("Windows etkin Hz değerini bildirmedi.")?;
        Ok(Target {
            monitor: id.to_string(),
            mode,
        })
    }

    // A dry run always uses SDC_VALIDATE. Never write Windows' persistent display database.
    pub fn configure(target: &Target, apply: bool) -> Result<Target, String> {
        let (mut paths, mut modes) = configuration()?;
        let catalog = Catalog::new();
        let mut selected = None;
        for (index, path) in paths.iter().enumerate() {
            let screen = read_path(path, &modes, Some(&catalog))?;
            if screen.id != target.monitor {
                continue;
            }
            if !path.targetInfo.targetAvailable.as_bool() {
                return Err("Monitörün bağlantısı kesiliyor.".into());
            }
            if selected.is_some() || screen.id.starts_with("target:") {
                return Err("Monitörün kalıcı kimliği doğrulanamadı.".into());
            }
            if !screen.modes.contains(&target.mode) {
                return Err(format!(
                    "{} istenen çözünürlük ve Hz değerini desteklemiyor.",
                    screen.model
                ));
            }
            selected = Some((index, screen.current.ok_or("Önceki mod okunamadı.")?));
        }
        let (index, current) = selected.ok_or("Profildeki monitör bağlı değil.")?;
        let previous = Target {
            monitor: target.monitor.clone(),
            mode: current,
        };
        if current == target.mode {
            return Ok(previous);
        }
        let source = unsafe { paths[index].sourceInfo.Anonymous.modeInfoIdx };
        if paths
            .iter()
            .filter(|p| unsafe { p.sourceInfo.Anonymous.modeInfoIdx } == source)
            .count()
            != 1
        {
            return Err("Yinelenen ekranlar bağımsız değiştirilemiyor. Windows’ta Genişlet modunu kullanın.".into());
        }
        let requested = target.mode;
        let src = unsafe { &mut modes[source as usize].Anonymous.sourceMode };
        src.width = requested.width;
        src.height = requested.height;
        // Let CCD calculate the signal timing for the exact rational requested on this path.
        // Retain all other active paths and their source/target timings.
        let dest = &mut paths[index].targetInfo;
        let old_index = unsafe { dest.Anonymous.modeInfoIdx };
        dest.Anonymous.modeInfoIdx = u32::MAX;
        dest.refreshRate = DISPLAYCONFIG_RATIONAL {
            Numerator: requested.numerator,
            Denominator: requested.denominator,
        };
        dest.scanLineOrdering = DISPLAYCONFIG_SCANLINE_ORDERING_PROGRESSIVE;
        if (old_index as usize) < modes.len() {
            modes.remove(old_index as usize);
            for path in &mut paths {
                for slot in unsafe {
                    [
                        &mut path.sourceInfo.Anonymous.modeInfoIdx,
                        &mut path.targetInfo.Anonymous.modeInfoIdx,
                    ]
                } {
                    if *slot != u32::MAX && *slot > old_index {
                        *slot -= 1;
                    }
                }
            }
        }
        let set = |action| {
            let result = unsafe {
                SetDisplayConfig(
                    Some(&paths),
                    Some(&modes),
                    SDC_USE_SUPPLIED_DISPLAY_CONFIG | action,
                )
            };
            if result == 0 {
                Ok(())
            } else {
                Err(format!(
                    "Windows ekran modunu {} (kod {result}).",
                    if action == SDC_VALIDATE {
                        "doğrulamadı"
                    } else {
                        "uygulayamadı"
                    }
                ))
            }
        };
        set(SDC_VALIDATE)?;
        if apply {
            if cfg!(test) || std::env::var_os("PIXEL_SHIFT_READ_ONLY_DISPLAY").is_some() {
                return Err(
                    "Salt okunur ekran denetimi etkin. Windows modu değiştirilmedi.".into(),
                );
            }
            set(SDC_APPLY)?;
            if Self::current(&target.monitor)? != *target {
                return Err("Uygulanan çözünürlük veya Hz, istenen modla eşleşmedi.".into());
            }
        }
        Ok(previous)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "interactive Windows desktop, SDC_VALIDATE only"]
    fn validate_alternatives_without_applying() {
        let screens = snapshot(true).unwrap();
        for screen in &screens {
            let original = Windows::current(&screen.id).unwrap();
            for mode in screen
                .modes
                .iter()
                .filter(|m| m.width == 1280 && m.height == 720)
                .take(1)
                .chain(
                    screen
                        .modes
                        .iter()
                        .find(|m| m.denominator != 1 && **m != original.mode),
                )
                .chain(
                    screen
                        .modes
                        .iter()
                        .find(|m| m.width == 1440 && m.height == 1080),
                )
                .chain(
                    screen
                        .modes
                        .iter()
                        .filter(|m| {
                            m.width == original.mode.width
                                && m.height == original.mode.height
                                && **m != original.mode
                        })
                        .take(1),
                )
            {
                let target = Target {
                    monitor: screen.id.clone(),
                    mode: *mode,
                };
                println!("SDC_VALIDATE {} {:?}", screen.model, mode);
                assert_eq!(Windows::configure(&target, false).unwrap(), original)
            }
            let mut invalid = original.clone();
            invalid.mode.denominator = 0;
            assert!(Windows::configure(&invalid, false).is_err());
            assert_eq!(Windows::current(&screen.id).unwrap(), original);
        }
    }
}
