use windows::Win32::Devices::Display::*;
use windows::Win32::Foundation::{ERROR_INSUFFICIENT_BUFFER, ERROR_SUCCESS};

#[derive(serde::Serialize)]
pub struct Monitor {
    id: String,
    name: String,
    model: String,
    resolution: String,
    refresh: String,
    primary: bool,
}

fn text(buffer: &[u16]) -> String {
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    String::from_utf16_lossy(&buffer[..end]).trim().to_owned()
}

fn hz(rate: DISPLAYCONFIG_RATIONAL) -> Option<String> {
    if rate.Denominator == 0 || rate.Numerator == 0 {
        return None;
    }
    let value = rate.Numerator as f64 / rate.Denominator as f64;
    let rounded = format!("{value:.3}");
    Some(format!(
        "{} Hz",
        rounded.trim_end_matches('0').trim_end_matches('.')
    ))
}

fn model_name(id: &str, friendly: &str) -> String {
    let product = id
        .split('#')
        .nth(1)
        .unwrap_or_default()
        .to_ascii_uppercase();
    if friendly.is_empty() {
        return if product.is_empty() {
            "Windows ekranı".to_owned()
        } else {
            format!("Monitör {product}")
        };
    }
    // Preserve the PnP manufacturer code when Windows only gives a model name.
    let maker = match product.get(..3) {
        Some("AUS" | "ACI") => "ASUS",
        Some("DEL") => "Dell",
        Some("GSM") => "LG",
        Some("SAM") => "Samsung",
        Some("ACR") => "Acer",
        Some("BNQ") => "BenQ",
        Some(code) if code.bytes().all(|c| c.is_ascii_uppercase()) => code,
        _ => return friendly.to_owned(),
    };
    if friendly
        .to_ascii_lowercase()
        .starts_with(&maker.to_ascii_lowercase())
    {
        friendly.to_owned()
    } else {
        format!("{maker} {friendly}")
    }
}

fn read_path(
    path: &DISPLAYCONFIG_PATH_INFO,
    modes: &[DISPLAYCONFIG_MODE_INFO],
) -> Result<Monitor, String> {
    let source = path.sourceInfo;
    let target = path.targetInfo;
    // QDC_ONLY_ACTIVE_PATHS without virtual-mode flags uses the full 32-bit mode indices.
    let source_info = modes
        .get(unsafe { source.Anonymous.modeInfoIdx } as usize)
        .filter(|m| m.infoType == DISPLAYCONFIG_MODE_INFO_TYPE_SOURCE)
        .ok_or("Etkin ekran çözünürlüğü okunamadı.")?;
    let mode = unsafe { source_info.Anonymous.sourceMode };
    let refresh = hz(target.refreshRate).or_else(|| {
        let info = modes
            .get(unsafe { target.Anonymous.modeInfoIdx } as usize)
            .filter(|m| m.infoType == DISPLAYCONFIG_MODE_INFO_TYPE_TARGET)?;
        hz(unsafe { info.Anonymous.targetMode.targetVideoSignalInfo.vSyncFreq })
    });

    let mut device = DISPLAYCONFIG_TARGET_DEVICE_NAME {
        header: DISPLAYCONFIG_DEVICE_INFO_HEADER {
            r#type: DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME,
            size: size_of::<DISPLAYCONFIG_TARGET_DEVICE_NAME>() as u32,
            adapterId: target.adapterId,
            id: target.id,
        },
        ..Default::default()
    };
    // The Win32 packet is repr(C) with the request header as its first member.
    let status = unsafe { DisplayConfigGetDeviceInfo(&raw mut device.header) };
    if status != 0 {
        return Err(format!("Ekran kimliği okunamadı ({status})."));
    }
    let mut id = text(&device.monitorDevicePath).to_ascii_lowercase();
    let model = model_name(&id, &text(&device.monitorFriendlyDeviceName));
    if id.is_empty() {
        // Virtual displays may lack a monitor device path. Keep cloned targets distinct.
        id = format!(
            "target:{}:{}:{}",
            target.adapterId.HighPart, target.adapterId.LowPart, target.id
        );
    }
    Ok(Monitor {
        id,
        name: String::new(),
        model,
        resolution: format!("{} × {}", mode.width, mode.height),
        refresh: refresh.unwrap_or_else(|| "Bilinmiyor".to_owned()),
        primary: mode.position.x == 0 && mode.position.y == 0,
    })
}

#[tauri::command]
pub fn read_monitors() -> Result<Vec<Monitor>, String> {
    let flags = QDC_ONLY_ACTIVE_PATHS;
    for _ in 0..3 {
        let (mut count, mut mode_count) = (0, 0);
        let status = unsafe { GetDisplayConfigBufferSizes(flags, &mut count, &mut mode_count) };
        if status != ERROR_SUCCESS {
            return Err(format!("Ekran bilgileri okunamadı ({}).", status.0));
        }
        if count == 0 {
            return Ok(Vec::new());
        }
        let mut paths = vec![DISPLAYCONFIG_PATH_INFO::default(); count as usize];
        let mut modes = vec![DISPLAYCONFIG_MODE_INFO::default(); mode_count as usize];
        // Windows may change topology between the size query and the snapshot.
        let status = unsafe {
            QueryDisplayConfig(
                flags,
                &mut count,
                paths.as_mut_ptr(),
                &mut mode_count,
                modes.as_mut_ptr(),
                None,
            )
        };
        if status == ERROR_INSUFFICIENT_BUFFER {
            continue;
        }
        if status != ERROR_SUCCESS {
            return Err(format!("Etkin ekranlar okunamadı ({}).", status.0));
        }
        modes.truncate(mode_count as usize);
        let mut monitors: Vec<_> = paths
            .iter()
            .take(count as usize)
            .map(|path| read_path(path, &modes))
            .collect::<Result<_, _>>()?;
        monitors.sort_by_key(|m| !m.primary);
        for (index, monitor) in monitors.iter_mut().enumerate() {
            monitor.name = format!("Ekran {}", index + 1);
        }
        return Ok(monitors);
    }
    Err("Ekran bağlantıları değişti. Yeniden deneyin.".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_keep_the_model_or_fall_back_to_product_id() {
        assert_eq!(model_name("display#aus1234#1", "Monitor"), "ASUS Monitor");
        assert_eq!(model_name("display#del1234#2", "DELL 27"), "DELL 27");
        assert_eq!(model_name("display#abc1234#3", ""), "Monitör ABC1234");
        assert_eq!(model_name("", ""), "Windows ekranı");
    }

    #[test]
    fn fractional_and_missing_refresh_rates() {
        let rate = |n, d| {
            hz(DISPLAYCONFIG_RATIONAL {
                Numerator: n,
                Denominator: d,
            })
        };
        assert_eq!(rate(60000, 1001).as_deref(), Some("59.94 Hz"));
        assert_eq!(rate(120000, 1000).as_deref(), Some("120 Hz"));
        assert_eq!(rate(0, 1), None);
        assert_eq!(rate(60, 0), None);
    }

    #[test]
    #[ignore = "requires an interactive Windows desktop"]
    fn live_snapshot() {
        let screens = read_monitors().unwrap();
        assert!(!screens.is_empty());
        let mut ids = std::collections::HashSet::new();
        for m in &screens {
            assert!(!m.id.is_empty() && ids.insert(&m.id));
            assert!(!m.model.is_empty());
            println!("{} {} {} {}", m.name, m.model, m.resolution, m.refresh);
        }
    }
}
