use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{LazyLock, Mutex};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, WindowEvent,
};
use windows::Win32::Globalization::{GetUserDefaultUILanguage, LCIDToLocaleName};
use windows::{
    Win32::Foundation::HWND,
    Win32::UI::Shell::{Shell_NotifyIconW, NIF_INFO, NIIF_INFO, NIM_MODIFY, NOTIFYICONDATAW},
    Win32::{
        Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE},
        System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX},
    },
};
use winreg::{enums::*, RegKey};

#[tauri::command]
pub fn windows_language() -> String {
    let mut name = [0u16; 85];
    let n = unsafe { LCIDToLocaleName(GetUserDefaultUILanguage() as u32, Some(&mut name), 0) };
    if n <= 1 {
        return "en".into();
    }
    String::from_utf16_lossy(&name[..n as usize - 1])
        .split('-')
        .next()
        .unwrap_or("en")
        .to_lowercase()
}

pub struct NativeLabels {
    open: MenuItem<tauri::Wry>,
    exit: MenuItem<tauri::Wry>,
    pub locale: Mutex<String>,
}

pub fn label<'a>(key: &'a str, locale: &str) -> &'a str {
    static CATALOG: LazyLock<serde_json::Value> = LazyLock::new(|| {
        serde_json::from_str(include_str!("../../lib/messages.json")).expect("translation catalog")
    });
    if locale == "tr" {
        return key;
    }
    CATALOG[key][locale]
        .as_str()
        .or_else(|| CATALOG[key]["en"].as_str())
        .unwrap_or(key)
}

#[tauri::command]
pub fn set_language(labels: tauri::State<NativeLabels>, locale: String) -> tauri::Result<()> {
    labels.open.set_text(label("Pixel Shift’i aç", &locale))?;
    labels.exit.set_text(label("Çıkış", &locale))?;
    *labels.locale.lock().unwrap_or_else(|e| e.into_inner()) = locale;
    Ok(())
}

#[derive(Default)]
pub struct Preferences {
    tray: AtomicBool,
    notifications: AtomicBool,
    after_launch: AtomicBool,
}

pub fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

pub fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let locale = windows_language();
    let open = MenuItem::with_id(
        app,
        "show",
        label("Pixel Shift’i aç", &locale),
        true,
        None::<&str>,
    )?;
    let exit = MenuItem::with_id(app, "exit", label("Çıkış", &locale), true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &exit])?;
    app.manage(NativeLabels {
        open,
        exit,
        locale: Mutex::new(locale),
    });
    TrayIconBuilder::with_id("pixel-shift")
        .icon(
            app.default_window_icon()
                .ok_or("Uygulama simgesi eksik")?
                .clone(),
        )
        .tooltip("Pixel Shift · ELAR")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "show" => show(app),
            "exit" if app.state::<crate::session::Engine>().busy() => show(app),
            "exit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                show(tray.app_handle());
            }
        })
        .build(app)?;
    crate::session::startup(app.handle());
    Ok(())
}

pub fn window_event(window: &tauri::Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        if window.state::<crate::session::Engine>().busy() {
            api.prevent_close();
            let _ = window.hide();
        } else if window.state::<Preferences>().tray.load(Ordering::Relaxed)
            && window.hide().is_ok()
        {
            api.prevent_close();
        }
    }
}

#[tauri::command]
pub fn preferences(
    state: tauri::State<Preferences>,
    tray: bool,
    notifications: bool,
    after_launch: bool,
) {
    state.tray.store(tray, Ordering::Relaxed);
    state.notifications.store(notifications, Ordering::Relaxed);
    state.after_launch.store(after_launch, Ordering::Relaxed);
}

pub fn on_game_started(app: &AppHandle) -> tauri::Result<()> {
    if app
        .state::<Preferences>()
        .after_launch
        .load(Ordering::Relaxed)
    {
        if let Some(window) = app.get_webview_window("main") {
            window.hide()?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn minimize(window: tauri::Window, state: tauri::State<Preferences>) -> Result<(), String> {
    let result = if state.tray.load(Ordering::Relaxed) {
        window.hide()
    } else {
        window.minimize()
    };
    result.map_err(|_| "Pencere küçültülemedi.".into())
}

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const NAME: &str = "Pixel Shift";

#[tauri::command]
pub fn startup(enabled: Option<bool>) -> Result<bool, String> {
    let path = std::env::current_exe().map_err(|_| "Uygulama yolu bulunamadı.")?;
    let command = format!("\"{}\"", path.display());
    let flags = if enabled.is_some() {
        KEY_READ | KEY_SET_VALUE
    } else {
        KEY_READ
    };
    let key = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags(RUN, flags)
        .map_err(|_| "Windows başlangıç ayarı açılamadı.")?;
    let read = || match key.get_value::<String, _>(NAME) {
        Ok(value) => Ok(Some(value)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(_) => Err("Başlangıç kaydı okunamadı."),
    };
    if let Some(on) = enabled {
        let previous = read()?;
        if previous
            .as_ref()
            .is_some_and(|v| !v.eq_ignore_ascii_case(&command))
        {
            return Err("Başka bir Pixel Shift kopyasının başlangıç kaydı korunuyor.".into());
        }
        if on {
            key.set_value(NAME, &command)
                .map_err(|_| "Başlangıç kaydı eklenemedi.")?;
        } else if previous.is_some() {
            key.delete_value(NAME)
                .map_err(|_| "Başlangıç kaydı kaldırılamadı.")?;
        }
    }
    Ok(read()?.is_some_and(|v| v.eq_ignore_ascii_case(&command)))
}

#[tauri::command]
pub fn notify(
    app: AppHandle,
    state: tauri::State<Preferences>,
    message: String,
) -> Result<(), String> {
    if !state.notifications.load(Ordering::Relaxed) {
        return Ok(());
    }
    let tray = app
        .tray_by_id("pixel-shift")
        .ok_or("Tepsi simgesi bulunamadı.")?;
    let sent = tray
        .with_inner_tray_icon(move |icon| {
            let mut data = NOTIFYICONDATAW {
                cbSize: size_of::<NOTIFYICONDATAW>() as u32,
                hWnd: HWND(icon.window_handle().cast()),
                uFlags: NIF_INFO,
                dwInfoFlags: NIIF_INFO,
                ..Default::default()
            };
            for (slot, c) in data
                .szInfoTitle
                .iter_mut()
                .zip("Pixel Shift".encode_utf16())
            {
                *slot = c;
            }
            let mut length = 0;
            for c in message.chars().filter(|c| !c.is_control()) {
                if length + c.len_utf16() >= data.szInfo.len() {
                    break;
                }
                length += c.encode_utf16(&mut data.szInfo[length..]).len();
            }
            // tray-icon 0.27 assigns the single icon ID 1 or 2 (an auto ID may
            // consume the first counter). NIM_MODIFY targets only our tray HWND.
            (1..=2).any(|id| {
                data.uID = id;
                unsafe { Shell_NotifyIconW(NIM_MODIFY, &data).as_bool() }
            })
        })
        .map_err(|_| "Tepsi simgesine erişilemedi.")?;
    if sent {
        Ok(())
    } else {
        Err("Windows bildirimi iletilemedi.".into())
    }
}

#[derive(serde::Serialize)]
pub struct Hardware {
    threads: Option<usize>,
    cpu: Option<String>,
    gpus: Vec<(String, u64)>,
    ram_mb: Option<u64>,
}

#[tauri::command]
pub async fn hardware() -> Hardware {
    let cpu = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
        .ok()
        .and_then(|k| k.get_value::<String, _>("ProcessorNameString").ok())
        .map(|v| v.trim().to_owned());
    let mut memory = MEMORYSTATUSEX {
        dwLength: size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    let ram_mb = unsafe { GlobalMemoryStatusEx(&mut memory) }
        .ok()
        .map(|_| memory.ullTotalPhys / 1048576);
    let mut gpus = Vec::new();
    if let Ok(factory) = unsafe { CreateDXGIFactory1::<IDXGIFactory1>() } {
        for i in 0.. {
            let Ok(adapter) = (unsafe { factory.EnumAdapters1(i) }) else {
                break;
            };
            if let Ok(desc) = unsafe { adapter.GetDesc1() } {
                if desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 == 0 {
                    let name = String::from_utf16_lossy(&desc.Description);
                    gpus.push((
                        name.trim_end_matches('\0').to_owned(),
                        desc.DedicatedVideoMemory as u64 / 1048576,
                    ));
                }
            }
        }
    }
    Hardware {
        cpu,
        gpus,
        ram_mb,
        threads: std::thread::available_parallelism().ok().map(|n| n.get()),
    }
}
