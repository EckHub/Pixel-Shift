use super::{executable, scan};
use std::{
    os::windows::io::AsRawHandle,
    path::{Path, PathBuf},
    process::Command,
    thread,
    time::{Duration, Instant},
};
use windows::{
    core::{w, HSTRING, PCWSTR, PWSTR},
    Win32::{
        Foundation::{
            CloseHandle, ERROR_NO_MORE_FILES, FILETIME, HANDLE, WAIT_OBJECT_0, WAIT_TIMEOUT,
        },
        System::{
            Diagnostics::ToolHelp::*, SystemInformation::GetSystemTimeAsFileTime, Threading::*,
        },
        UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
    },
};
use winreg::{enums::*, RegKey};

pub(super) enum Route {
    Riot(PathBuf),
    Epic(String),
}
pub(super) fn epic_route(ids: [&str; 3]) -> Option<Route> {
    ids.iter()
        .all(|id| {
            !id.is_empty()
                && id
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
        })
        .then(|| {
            Route::Epic(format!(
                "com.epicgames.launcher://apps/{}?action=launch&silent=true",
                ids.join("%3A")
            ))
        })
}

fn steam_path() -> Result<PathBuf, String> {
    for (root, key, value) in [
        (HKEY_CURRENT_USER, r"Software\Valve\Steam", "SteamPath"),
        (
            HKEY_LOCAL_MACHINE,
            r"SOFTWARE\WOW6432Node\Valve\Steam",
            "InstallPath",
        ),
    ] {
        if let Ok(dir) = RegKey::predef(root)
            .open_subkey(key)
            .and_then(|k| k.get_value::<String, _>(value))
        {
            let path = PathBuf::from(dir.replace('/', "\\")).join("steam.exe");
            if executable(&path) {
                return Ok(path);
            }
        }
    }
    Err("Steam.exe bulunamadı. Steam kurulumunu kontrol edin.".into())
}

enum Start {
    Direct,
    Client(PathBuf, Vec<String>),
    Link(String),
}
pub struct Plan {
    start: Start,
    expected: PathBuf,
    timeout: Duration,
}
fn same(a: &Path, b: &Path) -> bool {
    a.to_string_lossy().replace('/', "\\").to_lowercase()
        == b.to_string_lossy().replace('/', "\\").to_lowercase()
}
fn command(exe: &Path) -> Command {
    let mut cmd = Command::new(exe);
    if let Some(dir) = exe.parent() {
        cmd.current_dir(dir);
    }
    cmd
}
fn is_launcher(path: &Path) -> bool {
    let name = path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_ascii_lowercase();
    name.contains("launcher")
        || name.contains("anticheat")
        || matches!(
            name.as_str(),
            "steam.exe"
                | "riotclientservices.exe"
                | "leagueclient.exe"
                | "galaxyclient.exe"
                | "battle.net.exe"
                | "eadesktop.exe"
                | "ubisoftconnect.exe"
                | "pixel-shift.exe"
        )
}
impl Plan {
    pub fn prepare(source: Option<&str>, exe: &Path) -> Result<Self, String> {
        let plan = Self::resolve(source, exe)?;
        ensure_closed(&plan.expected)?;
        Ok(plan)
    }
    fn resolve(source: Option<&str>, exe: &Path) -> Result<Self, String> {
        if !executable(exe) {
            return Err(
                "Oyun EXE dosyası bulunamadı veya geçersiz. Profilde konumunu güncelleyin.".into(),
            );
        }
        let source = source.unwrap_or_default();
        let mut expected = exe.to_owned();
        let mut timeout = Duration::from_secs(150);
        let start = if source.is_empty() {
            Start::Direct
        } else {
            // Only installed launch metadata may supply a client, arguments or a URI.
            let entry = scan::all()
                .into_iter()
                .find(|g| g.source == source && same(Path::new(&g.exe), exe))
                .ok_or("Oyunun kurulum bilgileri değişti. Kütüphaneyi yeniden tarayın.")?;
            if let Some(id) = source.strip_prefix("steam:") {
                let app = id
                    .parse::<u32>()
                    .map_err(|_| "Steam uygulama kimliği geçersiz.")?;
                if app == 244210 {
                    expected = exe.with_file_name("acs.exe");
                    timeout = Duration::from_secs(600);
                }
                Start::Client(steam_path()?, vec!["-applaunch".into(), app.to_string()])
            } else if source.starts_with("gog:") {
                Start::Direct
            } else {
                match entry.route {
                    Some(Route::Epic(uri)) => {
                        if exe
                            .file_name()
                            .is_some_and(|f| f.eq_ignore_ascii_case("FortniteLauncher.exe"))
                        {
                            expected = exe.with_file_name("FortniteClient-Win64-Shipping.exe");
                        }
                        Start::Link(uri)
                    }
                    Some(Route::Riot(client)) => {
                        if !executable(&client)
                            || !client
                                .file_name()
                                .is_some_and(|n| n.eq_ignore_ascii_case("RiotClientServices.exe"))
                        {
                            return Err("Riot Client bulunamadı.".into());
                        }
                        let (product, relative) = match source {
                            "riot:valorant" => (
                                "valorant",
                                r"ShooterGame\Binaries\Win64\VALORANT-Win64-Shipping.exe",
                            ),
                            "riot:leagueoflegends" => {
                                timeout = Duration::from_secs(900);
                                ("league_of_legends", r"Game\League of Legends.exe")
                            }
                            "riot:legendsofruneterra" => ("bacon", "LoR.exe"),
                            _ => {
                                return Err(
                                    "Bu Riot oyununun başlatma yöntemi doğrulanamadı.".into()
                                )
                            }
                        };
                        expected = exe.with_file_name(relative);
                        Start::Client(
                            client,
                            vec![
                                format!("--launch-product={product}"),
                                "--launch-patchline=live".into(),
                            ],
                        )
                    }
                    None => {
                        return Err(
                            "Başlatıcı bilgisi doğrulanamadı. Oyun kurulumunu kontrol edin.".into(),
                        )
                    }
                }
            }
        };
        if is_launcher(&expected) || !executable(&expected) {
            return Err(
                "Gerçek oyun süreci belirlenemedi. Başlatıcı yerine oyun EXE dosyasını seçin."
                    .into(),
            );
        }
        Ok(Self {
            start,
            expected,
            timeout,
        })
    }

    pub fn launch(
        &self,
        mut check: impl FnMut() -> Result<(), String>,
    ) -> Result<GameProcess, String> {
        ensure_closed(&self.expected)?;
        check()?;
        let since = ticks(unsafe { GetSystemTimeAsFileTime() });
        let failed = |e: std::io::Error| format!("Oyun başlatılamadı. {e}");
        let mut client = match &self.start {
            Start::Direct => {
                let child = command(&self.expected).spawn().map_err(failed)?;
                return Ok(GameProcess::Direct(child));
            }
            Start::Client(exe, args) => Some(command(exe).args(args).spawn().map_err(failed)?),
            Start::Link(uri) => {
                let result = unsafe {
                    ShellExecuteW(
                        None,
                        w!("open"),
                        &HSTRING::from(uri),
                        PCWSTR::null(),
                        PCWSTR::null(),
                        SW_SHOWNORMAL,
                    )
                };
                if (result.0 as isize) <= 32 {
                    return Err("Epic Games Launcher açılamadı.".into());
                }
                None
            }
        };
        let started = Instant::now();
        while started.elapsed() < self.timeout {
            check()?;
            if let Some(process) = find(&self.expected, since)? {
                return Ok(GameProcess::Tracked(process));
            }
            if let Some(child) = client.as_mut() {
                if let Some(status) = child.try_wait().map_err(failed)? {
                    if !status.success() {
                        return Err(format!("Başlatıcı isteği reddetti ({status})."));
                    }
                    // A running launcher may accept the request via another short-lived process.
                    client = None;
                }
            }
            thread::sleep(Duration::from_millis(400));
        }
        Err("Süre doldu. Oyun işlemi doğrulanamadı. Başlatıcıyı ve oturum açma durumunu kontrol edin.".into())
    }
}

pub enum GameProcess {
    Direct(std::process::Child),
    Tracked(Process),
}
impl GameProcess {
    pub fn completed_seconds(&self) -> Option<u64> {
        let handle = match self {
            Self::Tracked(process) => process.0,
            Self::Direct(child) => HANDLE(child.as_raw_handle()),
        };
        let (mut start, mut end) = (FILETIME::default(), FILETIME::default());
        unsafe {
            GetProcessTimes(
                handle,
                &mut start,
                &mut end,
                &mut FILETIME::default(),
                &mut FILETIME::default(),
            )
        }
        .ok()?;
        ticks(end)
            .checked_sub(ticks(start))
            .map(|ticks| ticks / 10_000_000)
    }
    pub fn failed(&self) -> bool {
        let handle = match self {
            Self::Tracked(process) => process.0,
            Self::Direct(child) => HANDLE(child.as_raw_handle()),
        };
        let mut code = 0;
        unsafe { GetExitCodeProcess(handle, &mut code) }.is_ok() && code != 0
    }
    pub fn ended(&mut self) -> Result<bool, String> {
        match self {
            Self::Direct(child) => Ok(child
                .try_wait()
                .map_err(|_| "Oyun durumu okunamadı.")?
                .is_some()),
            Self::Tracked(handle) => match unsafe { WaitForSingleObject(handle.0, 0) } {
                WAIT_TIMEOUT => Ok(false),
                WAIT_OBJECT_0 => Ok(true),
                _ => Err("Oyun sürecinin durumu alınamadı.".into()),
            },
        }
    }
}

pub struct Process(HANDLE);
impl Drop for Process {
    fn drop(&mut self) {
        unsafe {
            let _ = CloseHandle(self.0);
        }
    }
}
fn ticks(t: FILETIME) -> u64 {
    (t.dwHighDateTime as u64) << 32 | t.dwLowDateTime as u64
}
fn ensure_closed(path: &Path) -> Result<(), String> {
    if find(path, 0)?.is_some() {
        return Err("Oyun zaten açık. Önce mevcut oturumu kapatın.".into());
    }
    Ok(())
}

// PID alone is reusable; pin the matching process object by its handle until exit.
fn find(path: &Path, since: u64) -> Result<Option<Process>, String> {
    let name = path
        .file_name()
        .ok_or("Oyun dosyası adı geçersiz.")?
        .to_string_lossy();
    unsafe {
        let list = Process(
            CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)
                .map_err(|_| "Süreç listesi okunamadı.")?,
        );
        let mut item = PROCESSENTRY32W {
            dwSize: size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        Process32FirstW(list.0, &mut item).map_err(|_| "Süreçler listelenemedi.")?;
        loop {
            let len = item
                .szExeFile
                .iter()
                .position(|&x| x == 0)
                .unwrap_or(item.szExeFile.len());
            if String::from_utf16_lossy(&item.szExeFile[..len]).to_lowercase()
                == name.to_lowercase()
            {
                let proc = Process(
                    OpenProcess(
                        PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE,
                        false,
                        item.th32ProcessID,
                    )
                    .map_err(|_| "Eşleşen oyun sürecine erişilemedi. İzinleri kontrol edin.")?,
                );
                let mut buf = vec![0u16; 32768];
                let mut n = buf.len() as u32;
                QueryFullProcessImageNameW(
                    proc.0,
                    PROCESS_NAME_WIN32,
                    PWSTR(buf.as_mut_ptr()),
                    &mut n,
                )
                .map_err(|_| "Oyun işleminin yolu doğrulanamadı.")?;
                if same(
                    path,
                    Path::new(&String::from_utf16_lossy(&buf[..n as usize])),
                ) {
                    let mut born = FILETIME::default();
                    GetProcessTimes(
                        proc.0,
                        &mut born,
                        &mut FILETIME::default(),
                        &mut FILETIME::default(),
                        &mut FILETIME::default(),
                    )
                    .map_err(|_| "İşlemin başlangıç zamanı okunamadı.")?;
                    if ticks(born) >= since && WaitForSingleObject(proc.0, 0) == WAIT_TIMEOUT {
                        return Ok(Some(proc));
                    }
                }
            }
            if let Err(error) = Process32NextW(list.0, &mut item) {
                if error.code() != ERROR_NO_MORE_FILES.to_hresult() {
                    return Err("Süreç taraması tamamlanamadı.".into());
                }
                return Ok(None);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn short_lived_fixture() {
        if std::env::var_os("PIXEL_SHIFT_TEST_CHILD").is_some() {
            thread::sleep(Duration::from_millis(1250));
        }
    }
    #[test]
    fn new_process_exit_is_detected_while_parent_stays_open() {
        let exe = std::env::current_exe().unwrap();
        let since = ticks(unsafe { GetSystemTimeAsFileTime() });
        let mut child = Command::new(&exe)
            .args(["--exact", "games::launch::tests::short_lived_fixture"])
            .env("PIXEL_SHIFT_TEST_CHILD", "1")
            .stdout(std::process::Stdio::null())
            .spawn()
            .unwrap();
        let mut game = GameProcess::Tracked(find(&exe, since).unwrap().unwrap());
        assert!(!game.ended().unwrap());
        assert!(child.wait().unwrap().success());
        assert!(game.ended().unwrap());
        assert!(game.completed_seconds().unwrap() >= 1);
        assert!(!game.failed());
        assert!(find(&exe, 0).unwrap().is_some());
    }
    #[test]
    fn existing_process_is_not_a_new_session() {
        let exe = std::env::current_exe().unwrap();
        assert!(ensure_closed(&exe).is_err());
        assert!(find(&exe, u64::MAX).unwrap().is_none());
        assert!(find(&exe, 0).unwrap().is_some());
        assert!(find(
            &Path::new(r"C:\elsewhere").join(exe.file_name().unwrap()),
            0
        )
        .unwrap()
        .is_none());
    }
    #[test]
    fn client_is_not_game_and_uris_are_bounded() {
        for name in [
            "steam.exe",
            "RiotClientServices.exe",
            "EpicGamesLauncher.exe",
            "LeagueClient.exe",
        ] {
            assert!(is_launcher(Path::new(name)));
        }
        assert!(epic_route(["test", "id", "a?run=foo"]).is_none());
        assert!(
            matches!(epic_route(["test","id","art"]),Some(Route::Epic(s)) if s=="com.epicgames.launcher://apps/test%3Aid%3Aart?action=launch&silent=true")
        );
    }
    #[test]
    #[ignore = "read-only installed launcher preflight"]
    fn clients_on_this_pc() {
        let entries = scan::all();
        for item in entries.iter().filter(|g| {
            matches!(
                g.source.as_str(),
                "steam:730" | "riot:valorant" | "riot:leagueoflegends"
            )
        }) {
            let plan = Plan::resolve(Some(&item.source), Path::new(&item.exe)).unwrap();
            println!("{} -> {:?}", item.title, plan.expected.file_name());
            assert!(!is_launcher(&plan.expected));
        }
    }
}
