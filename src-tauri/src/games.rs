pub mod launch;
mod scan;
mod shell;
use std::{
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

#[derive(serde::Serialize)]
pub struct Entry {
    source: String,
    title: String,
    launcher: String,
    exe: String,
    build: String,
    icon: Option<String>,
    #[serde(skip)]
    route: Option<launch::Route>,
}

fn local(path: &Path) -> bool {
    use std::path::{Component, Prefix};
    path.is_absolute()
        && matches!(path.components().next(), Some(Component::Prefix(p)) if matches!(p.kind(),Prefix::Disk(_)))
}

fn ext(path: &Path, extension: &str) -> bool {
    path.extension()
        .is_some_and(|v| v.eq_ignore_ascii_case(extension))
}

fn executable(path: &Path) -> bool {
    if !local(path) || !ext(path, "exe") {
        return false;
    }
    let Ok(mut file) = fs::File::open(path) else {
        return false;
    };
    let mut header = [0; 64];
    if file.read_exact(&mut header).is_err() || &header[..2] != b"MZ" {
        return false;
    }
    let offset = u32::from_le_bytes(header[60..].try_into().unwrap());
    let mut pe = [0; 4];
    file.seek(SeekFrom::Start(offset as u64)).is_ok()
        && file.read_exact(&mut pe).is_ok()
        && &pe == b"PE\0\0"
}

fn entry(path: &Path, source: String, title: String, launcher: &str, build: String) -> Entry {
    Entry {
        source,
        title,
        launcher: launcher.into(),
        exe: path.to_string_lossy().replace('/', "\\"),
        build,
        icon: None,
        route: None,
    }
}

fn selected(path: PathBuf) -> Result<Entry, String> {
    if !local(&path) {
        return Err("Yerel bir oyun dosyası seçin.".into());
    }
    let title = path
        .file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    let mut target = path.clone();
    let mut custom = PathBuf::new();
    let mut steam = None;
    if ext(&path, "url") {
        let data = fs::read_to_string(&path).map_err(|_| "Kısayol okunamadı.")?;
        steam = data.lines().find_map(|line| {
            line.trim()
                .strip_prefix("URL=steam://rungameid/")?
                .parse::<u32>()
                .ok()
        });
        if steam.is_none() {
            return Err(
                "Yalnızca yerel Steam oyunlarına ait .url kısayolları destekleniyor.".into(),
            );
        }
    } else if ext(&path, "lnk") {
        let (exe, args, icon) = shell::link(&path).map_err(|_| "Windows kısayolu okunamadı.")?;
        if exe
            .file_name()
            .is_some_and(|v| v.eq_ignore_ascii_case("steam.exe"))
        {
            let mut parts = args.split_whitespace();
            if parts.next() == Some("-applaunch") {
                steam = parts.next().and_then(|v| v.parse().ok())
            }
            if steam.is_none() {
                return Err(
                    "Steam kısayolundan oyun belirlenemedi. Oyunun EXE dosyasını seçin.".into(),
                );
            }
        } else if exe
            .file_name()
            .is_some_and(|v| v.eq_ignore_ascii_case("RiotClientServices.exe"))
        {
            let product = args
                .split_whitespace()
                .find_map(|a| a.strip_prefix("--launch-product="));
            let source = match product {
                Some("valorant") => "riot:valorant",
                Some("league_of_legends") => "riot:leagueoflegends",
                Some("bacon") => "riot:legendsofruneterra",
                _ => return Err("Riot kısayolundaki oyun tanınamadı.".into()),
            };
            // Never forward shortcut arguments. Rebuild the command from installed metadata.
            let mut game = scan::all()
                .into_iter()
                .find(|e| e.source == source)
                .ok_or("Riot kısayolunun yerel kurulumu bulunamadı.")?;
            game.icon = shell::icon(Path::new(&game.exe));
            return Ok(game);
        } else if !args.trim().is_empty() {
            return Err(
                "Bu kısayol ek komutlar içeriyor. Oyunun EXE dosyasını doğrudan seçin.".into(),
            );
        }
        target = exe;
        custom = icon;
    }
    let mut game = if let Some(id) = steam {
        scan::steam()
            .into_iter()
            .find(|g| g.source == format!("steam:{id}"))
            .ok_or("Kısayoldaki Steam oyunu yerel kitaplıkta bulunamadı.")?
    } else {
        if !executable(&target) {
            return Err("Geçerli bir Windows oyun EXE dosyası bulunamadı.".into());
        }
        scan::all()
            .into_iter()
            .find(|game| Path::new(&game.exe) == target)
            .unwrap_or_else(|| entry(&target, String::new(), title, "Manuel", String::new()))
    };
    if local(&custom) && ext(&custom, "ico") && custom.is_file() {
        game.icon = shell::icon(&custom);
    }
    if game.icon.is_none() {
        game.icon = shell::icon(Path::new(&game.exe))
    }
    Ok(game)
}

#[tauri::command]
pub async fn pick_game(
    window: tauri::Window,
    labels: tauri::State<'_, crate::desktop::NativeLabels>,
) -> Result<Option<Entry>, String> {
    let locale = labels
        .locale
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone();
    let hwnd = window.hwnd().map_err(|_| "Pencere bulunamadı.")?.0 as isize;
    tauri::async_runtime::spawn_blocking(move || {
        let _com = shell::Apartment::open()?;
        let file = shell::choose(windows::Win32::Foundation::HWND(hwnd as _), &locale)
            .map_err(|_| "Dosya seçici açılamadı.")?;
        file.map(selected).transpose()
    })
    .await
    .map_err(|_| "Dosya seçimi tamamlanamadı.")?
}

#[tauri::command]
pub async fn inspect_files(paths: Vec<PathBuf>) -> Result<Vec<(bool, Option<String>)>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _com = shell::Apartment::open()?;
        Ok(paths
            .into_iter()
            .map(|path| {
                let valid = executable(&path);
                (valid, if valid { shell::icon(&path) } else { None })
            })
            .collect())
    })
    .await
    .map_err(|_| "Oyun bilgileri okunamadı.")?
}

#[tauri::command]
pub async fn scan_games() -> Result<Vec<Entry>, String> {
    tauri::async_runtime::spawn_blocking(scan::all)
        .await
        .map_err(|_| "Oyun taraması tamamlanamadı.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_non_games() {
        assert!(selected("https://example.org/game.exe".into()).is_err());
        assert!(selected(r"C:\missing\game.bat".into()).is_err());
        assert!(!local(Path::new(r"\\server\share\game.exe")));
    }
    #[test]
    fn windows_shortcut_resolves_to_the_same_exe() {
        use windows::{
            core::{Interface, HSTRING},
            Win32::{
                System::Com::*,
                UI::Shell::{IShellLinkW, ShellLink},
            },
        };
        let _com = shell::Apartment::open().unwrap();
        let exe = std::env::current_exe().unwrap();
        let shortcut = exe.with_extension("lnk");
        unsafe {
            let link: IShellLinkW =
                CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).unwrap();
            link.SetPath(&HSTRING::from(exe.as_os_str())).unwrap();
            let file: IPersistFile = link.cast().unwrap();
            file.Save(&HSTRING::from(shortcut.as_os_str()), true)
                .unwrap();
        }
        let game = selected(shortcut).unwrap();
        assert_eq!(Path::new(&game.exe), exe);
        assert!(game.icon.is_some());
    }
    #[test]
    #[ignore = "requires an interactive Windows desktop"]
    fn local_library() {
        let _com = shell::Apartment::open().unwrap();
        let sample = selected(std::env::current_exe().unwrap()).unwrap();
        assert!(sample
            .icon
            .unwrap()
            .starts_with("data:image/png;base64,iVBOR"));
        let entries = scan::all();
        for game in &entries {
            assert!(!game.exe.contains('/'));
            assert!(executable(Path::new(&game.exe)));
            println!(
                "{} · {} · {:?}",
                game.launcher,
                game.title,
                Path::new(&game.exe).file_name()
            );
        }
        println!("{} installations", entries.len());
    }
}
