use super::{entry, executable, ext, local, Entry};
use serde_json::Value;
use std::{
    collections::HashSet,
    env, fs,
    path::{Component, Path, PathBuf},
};
use winreg::{enums::*, RegKey};

fn metadata(path: &Path) -> Option<String> {
    if !local(path) || fs::metadata(path).ok()?.len() > 4 * 1024 * 1024 {
        return None;
    }
    fs::read_to_string(path).ok()
}

fn json(path: &Path) -> Option<Value> {
    serde_json::from_str(metadata(path)?.trim_start_matches('\u{feff}')).ok()
}

fn files(dir: &Path) -> impl Iterator<Item = PathBuf> {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
}

fn pairs(input: &str) -> impl Iterator<Item = (&str, &str)> {
    input.lines().filter_map(|line| {
        let mut fields = line.split('"');
        let key = fields.nth(1)?;
        let value = fields.nth(1)?;
        Some((key, value))
    })
}

fn relative(dir: &Path, name: &str) -> Option<PathBuf> {
    let child = Path::new(name);
    if !local(dir)
        || name.is_empty()
        || child
            .components()
            .any(|c| !matches!(c, Component::Normal(_)))
    {
        return None;
    }
    Some(dir.join(child))
}

fn normalized(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_lowercase()
}

// Steam manifests generally have no launch command. Prefer known paths and offer
// only local executable candidates from this installation, never helper tools.
fn find_exe(root: &Path, title: &str) -> Option<PathBuf> {
    let key = normalized(title);
    let mut dirs = vec![(root.to_owned(), 0)];
    let mut choices = Vec::new();
    let mut budget = 5000;
    while let Some((dir, depth)) = dirs.pop() {
        for item in files(&dir) {
            if budget == 0 {
                break;
            }
            budget -= 1;
            let name = normalized(item.file_stem()?.to_str()?);
            if [
                "unins",
                "crash",
                "redist",
                "anticheat",
                "support",
                "prereq",
                "setup",
                "installer",
                "dxsetup",
                "vcredist",
                "cef",
                "reporter",
                "updater",
                "unityplayer",
                "easyanticheat",
                "benchmark",
                "battleye",
                "dotnet",
                "webhelper",
                "bootstrap",
                "repair",
                "diagnostic",
            ]
            .iter()
            .any(|s| name.contains(s))
            {
                continue;
            }
            if item.is_symlink() {
                continue;
            }
            if item.is_dir() {
                if depth < 5 {
                    dirs.push((item, depth + 1))
                }
            } else if ext(&item, "exe") {
                let weight = if name == key {
                    100
                } else if name.contains("shipping") {
                    80
                } else if name.len() > 2 && key.contains(&name) {
                    70
                } else if name.contains("launcher") {
                    5
                } else if depth == 0 {
                    50
                } else {
                    20
                };
                choices.push((weight, item.metadata().map(|m| m.len()).unwrap_or(0), item));
            }
        }
        if budget == 0 {
            break;
        }
    }
    choices.sort_unstable();
    choices
        .into_iter()
        .rev()
        .find_map(|(_, _, p)| executable(&p).then_some(p))
}

fn steam_game(dir: &Path, manifest: &str) -> Option<Entry> {
    let field =
        |key: &str| pairs(manifest).find_map(|(k, v)| k.eq_ignore_ascii_case(key).then_some(v));
    let id = field("appid")?.parse::<u32>().ok()?;
    let title = field("name")?.to_owned();
    if [228980, 250820, 431960, 1070560, 1391110, 1628350].contains(&id)
        || field("StateFlags")?.parse::<u32>().ok()? & 4 == 0
    {
        return None;
    }
    let root = relative(&dir.join("common"), field("installdir")?)?;
    let hint = match id {
        730 => r"game\bin\win64\cs2.exe",
        578080 => r"TslGame\Binaries\Win64\TslGame.exe",
        1172470 => "r5apex.exe",
        570 => r"game\bin\win64\dota2.exe",
        252490 => "RustClient.exe",
        227300 => r"bin\win_x64\eurotrucks2.exe",
        1245620 => r"Game\eldenring.exe",
        1086940 => r"bin\bg3_dx11.exe",
        271590 => "GTA5.exe",
        _ => "",
    };
    let exe = relative(&root, hint)
        .filter(|p| executable(p))
        .or_else(|| find_exe(&root, &title))?;
    Some(entry(
        &exe,
        format!("steam:{id}"),
        title,
        "Steam",
        field("buildid").unwrap_or_default().into(),
    ))
}

pub fn steam() -> Vec<Entry> {
    let mut roots = Vec::new();
    for (hive, key, field) in [
        (HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamPath"),
        (
            HKEY_LOCAL_MACHINE,
            r"SOFTWARE\WOW6432Node\Valve\Steam",
            "InstallPath",
        ),
    ] {
        if let Ok(value) = RegKey::predef(hive)
            .open_subkey(key)
            .and_then(|k| k.get_value::<String, _>(field))
        {
            roots.push(PathBuf::from(value));
        }
    }
    if let Some(base) = env::var_os("ProgramFiles(x86)") {
        roots.push(PathBuf::from(base).join("Steam"));
    }
    for root in roots.clone() {
        if let Some(data) = metadata(&root.join("steamapps/libraryfolders.vdf")) {
            roots.extend(
                pairs(&data)
                    .filter(|(k, _)| *k == "path")
                    .map(|(_, v)| PathBuf::from(v.replace("\\\\", "\\"))),
            );
        }
    }
    let mut seen = HashSet::new();
    let mut result = vec![];
    for root in roots {
        if !local(&root) || !seen.insert(root.to_string_lossy().replace('/', "\\").to_lowercase()) {
            continue;
        }
        let dir = root.join("steamapps");
        for file in files(&dir).filter(|p| ext(p, "acf")) {
            if let Some(game) = metadata(&file).and_then(|s| steam_game(&dir, &s)) {
                result.push(game)
            }
        }
    }
    result
}

fn epic(file: &Path) -> Option<Entry> {
    let data = json(file)?;
    if data["bIsIncompleteInstall"] == true || data["bIsApplication"] == false {
        return None;
    }
    let exe = relative(
        Path::new(data["InstallLocation"].as_str()?),
        data["LaunchExecutable"].as_str()?,
    )?;
    if !executable(&exe) {
        return None;
    }
    let mut game = entry(
        &exe,
        format!("epic:{}", data["AppName"].as_str()?),
        data["DisplayName"].as_str()?.into(),
        "Epic Games",
        data["AppVersionString"].as_str().unwrap_or_default().into(),
    );
    if let (Some(namespace), Some(catalog), Some(app)) = (
        data["CatalogNamespace"].as_str(),
        data["CatalogItemId"].as_str(),
        data["AppName"].as_str(),
    ) {
        game.route = super::launch::epic_route([namespace, catalog, app])
    }
    Some(game)
}

pub fn all() -> Vec<Entry> {
    let mut result = steam();
    let data =
        PathBuf::from(env::var_os("ProgramData").unwrap_or_else(|| r"C:\ProgramData".into()));
    result.extend(
        files(&data.join("Epic/EpicGamesLauncher/Data/Manifests"))
            .filter(|p| ext(p, "item"))
            .filter_map(|p| epic(&p)),
    );
    if let Some(riot) = json(&data.join("Riot Games/RiotClientInstalls.json")) {
        if let Some(installs) = riot["associated_client"].as_object() {
            for (location, client) in installs {
                let root = Path::new(location);
                for (title, path) in [
                    ("VALORANT", r"VALORANT.exe"),
                    ("League of Legends", "LeagueClient.exe"),
                    ("Legends of Runeterra", "LoR.exe"),
                ] {
                    let exe = root.join(path);
                    if executable(&exe) {
                        let mut game = entry(
                            &exe,
                            format!("riot:{}", normalized(title)),
                            title.into(),
                            "Riot Games",
                            String::new(),
                        );
                        game.route = client.as_str().map(|p| {
                            super::launch::Route::Riot(PathBuf::from(p.replace('/', "\\")))
                        });
                        result.push(game);
                    }
                }
            }
        }
    }
    if let Ok(games) =
        RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(r"SOFTWARE\WOW6432Node\GOG.com\Games")
    {
        for id in games.enum_keys().flatten() {
            let Ok(key) = games.open_subkey(&id) else {
                continue;
            };
            if let (Ok(title), Ok(exe)) = (
                key.get_value::<String, _>("gameName"),
                key.get_value::<String, _>("exe"),
            ) {
                if executable(Path::new(&exe)) {
                    result.push(entry(
                        Path::new(&exe),
                        format!("gog:{id}"),
                        title,
                        "GOG",
                        String::new(),
                    ))
                }
            }
        }
    }
    result.sort_by_key(|g| g.title.to_lowercase());
    let mut seen = HashSet::new();
    result.retain(|g| seen.insert(g.exe.to_lowercase()));
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn paths_stay_within_installation() {
        let root = Path::new(r"C:\Games");
        assert!(relative(root, r"..\abc.exe").is_none());
        assert!(relative(root, r"C:\abc.exe").is_none());
        assert_eq!(
            relative(root, r"game\abc.exe").unwrap(),
            root.join(r"game\abc.exe")
        );
    }
    #[test]
    fn manifest_keys_and_uninstalled_games() {
        let manifest =
            "\"appid\" \"730\"\n\"name\" \"Sample\"\n\"StateFlags\" \"1\"\n\"installdir\" \"game\"";
        assert_eq!(pairs(manifest).count(), 4);
        assert!(steam_game(Path::new(r"C:\Games"), manifest).is_none());
    }
}
