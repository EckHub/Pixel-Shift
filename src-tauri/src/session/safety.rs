use crate::displays::{Target, Windows};
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::mpsc,
    thread,
    time::Duration,
};

pub trait Display {
    fn check(&self, target: &Target) -> Result<Target, String>;
    fn set(&self, target: &Target) -> Result<(), String>;
}
impl Display for Windows {
    fn check(&self, target: &Target) -> Result<Target, String> {
        Self::configure(target, false)
    }
    fn set(&self, target: &Target) -> Result<(), String> {
        Self::configure(target, true).map(|_| ())
    }
}

// The journal has one slot. We never leave two monitors with an unconfirmed change.
pub struct Journal {
    directory: PathBuf,
    _lease: File,
}
impl Journal {
    pub fn open() -> Result<Self, String> {
        let root = std::env::var_os("LOCALAPPDATA").ok_or("Yerel uygulama dizini bulunamadı.")?;
        Self::at(PathBuf::from(root).join("com.elar.pixelshift"))
    }
    fn at(directory: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(&directory).map_err(|_| "Kurtarma dizini açılamadı.")?;
        let lease = File::options()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(directory.join("display.lock"))
            .map_err(|_| "Ekran kilidi açılamadı.")?;
        lease
            .try_lock()
            .map_err(|_| "Başka bir Pixel Shift oturumu ekranı kullanıyor.")?;
        Ok(Self {
            directory,
            _lease: lease,
        })
    }
    fn store(&self, target: Option<&Target>) -> Result<(), String> {
        let temp = self.directory.join("pending-mode.tmp");
        let write = || -> std::io::Result<()> {
            let mut file = File::create(&temp)?;
            serde_json::to_writer(&mut file, &target)?;
            file.sync_all()?;
            drop(file);
            fs::rename(&temp, self.directory.join("pending-mode.json"))
        };
        write().map_err(|_| "Güvenli dönüş bilgisi kaydedilemedi.".into())
    }
    fn pending(&self) -> Result<Option<Target>, String> {
        match fs::read(self.directory.join("pending-mode.json")) {
            Ok(bytes) => serde_json::from_slice(&bytes)
                .map_err(|_| "Yarım kalan ekran kaydı okunamadı.".into()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(_) => Err("Ekran kurtarma bilgisi açılamadı.".into()),
        }
    }
    pub fn recover(&self, display: &impl Display) -> Result<bool, String> {
        let Some(saved) = self.pending()? else {
            return Ok(false);
        };
        // Re-resolve the device path each time. Never substitute the primary screen.
        if display.check(&saved)? != saved {
            display.set(&saved)?;
        }
        self.store(None)?;
        Ok(true)
    }

    pub fn run(
        &self,
        display: &impl Display,
        game: &Target,
        desktop: &Target,
        mut confirm: impl FnMut(&Target, bool) -> Result<(), String>,
        play: impl FnOnce() -> Result<(), String>,
    ) -> Result<(), String> {
        if self.pending()?.is_some() {
            return Err("Önce yarım kalan ekran işlemini kurtarın.".into());
        }
        let original = display.check(game)?;
        let baseline = display.check(desktop)?;
        self.store(Some(&original))?;
        let transaction = || -> Result<(), String> {
            if *game != original {
                display.set(game)?;
                confirm(game, false)?;
            }
            play()?;
            // Only a real game exit reaches here. Never enforce a game mode while playing.
            if desktop.monitor != game.monitor {
                self.recover(display)?;
                self.store(Some(&baseline))?;
            }
            if display.check(desktop)? != *desktop {
                display.set(desktop)?;
                if baseline != *desktop {
                    confirm(desktop, true)?;
                }
            }
            self.store(None)
        };
        match transaction() {
            Ok(()) => Ok(()),
            Err(reason) => match self.recover(display) {
                Ok(_) => Err(reason),
                Err(e) => Err(format!(
                    "{reason} Güvenli dönüş bekliyor. {e} Monitörü bağlayıp tekrar deneyin."
                )),
            },
        }
    }
}

// The same binary in watchdog mode never creates a webview or launches games.
// An inherited pipe reports unexpected parent death independently of WebView2.
pub struct Watchdog(Child);
impl Watchdog {
    pub fn arm() -> Result<Self, String> {
        let mut child = Command::new(std::env::current_exe().map_err(|_| "Uygulama bulunamadı.")?)
            .arg("--display-watchdog")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .map_err(|_| "Ekran koruma süreci başlatılamadı.")?;
        let mut output = child.stdout.take().ok_or("Koruma kanalı bulunamadı.")?;
        let (tx, rx) = mpsc::channel();
        thread::spawn(move || {
            let mut ready = [0];
            if output.read_exact(&mut ready).is_ok() && ready == [1] {
                let _ = tx.send(());
            }
        });
        rx.recv_timeout(Duration::from_secs(5))
            .map_err(|_| "Ekran koruması doğrulanamadı. Mod değiştirilmedi.")?;
        Ok(Self(child))
    }
    pub fn disarm(mut self) {
        if let Some(mut input) = self.0.stdin.take() {
            let _ = input.write_all(&[1]);
        }
    }
}

pub fn watch() {
    if std::io::stdout()
        .write_all(&[1])
        .and_then(|_| std::io::stdout().flush())
        .is_err()
    {
        return;
    }
    let mut done = [0];
    if std::io::stdin().read_exact(&mut done).is_ok() && done == [1] {
        return;
    }
    for _ in 0..30 {
        if let Ok(journal) = Journal::open() {
            if journal.recover(&Windows).is_ok() {
                return;
            }
        }
        thread::sleep(Duration::from_millis(300));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{cell::RefCell, collections::HashMap};
    fn target(id: &str, w: u32) -> Target {
        serde_json::from_value(serde_json::json!({"monitor":id,"mode":{"width":w,"height":1080,"numerator":60000,"denominator":1001}})).unwrap()
    }
    struct Fake(RefCell<HashMap<String, Target>>);
    impl Display for Fake {
        fn check(&self, t: &Target) -> Result<Target, String> {
            self.0
                .borrow()
                .get(&t.monitor)
                .cloned()
                .ok_or("disconnected".into())
        }
        fn set(&self, t: &Target) -> Result<(), String> {
            self.check(t)?;
            self.0.borrow_mut().insert(t.monitor.clone(), t.clone());
            if t.mode.width == 999 {
                return Err("driver failure".into());
            }
            Ok(())
        }
    }
    fn fixture() -> (Journal, Fake, Target, Target) {
        let dir = std::env::temp_dir().join(format!(
            "pixel-shift-test-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        let desk = target("a", 1920);
        let device = Fake(RefCell::new(HashMap::from([
            ("a".into(), desk.clone()),
            ("b".into(), target("b", 1600)),
        ])));
        (Journal::at(dir).unwrap(), device, target("a", 1440), desk)
    }
    #[test]
    fn timeout_or_partial_driver_failure_never_launches() {
        let (j, d, g, b) = fixture();
        for request in [g, target("a", 999)] {
            assert!(j
                .run(
                    &d,
                    &request,
                    &b,
                    |_, _| Err("timeout".into()),
                    || panic!("started")
                )
                .is_err());
            assert_eq!(d.check(&b).unwrap(), b);
            assert!(j.pending().unwrap().is_none());
        }
    }
    #[test]
    fn failed_launch_and_unconfirmed_desktop_restore_original() {
        let (j, d, g, b) = fixture();
        for fail in [true, false] {
            assert!(j
                .run(
                    &d,
                    &g,
                    &target("a", 1280),
                    |_, exit| if exit { Err("timeout".into()) } else { Ok(()) },
                    || if fail { Err("launch".into()) } else { Ok(()) }
                )
                .is_err());
            assert_eq!(d.check(&b).unwrap(), b);
        }
    }
    #[test]
    fn lease_crash_and_disconnected_target_are_safe() {
        let (j, d, g, b) = fixture();
        assert!(Journal::at(j.directory.clone()).is_err());
        j.store(Some(&b)).unwrap();
        d.set(&g).unwrap();
        let dir = j.directory.clone();
        drop(j);
        let j = Journal::at(dir).unwrap();
        d.0.borrow_mut().remove("a");
        assert!(j.recover(&d).is_err());
        assert_eq!(d.check(&target("b", 0)).unwrap(), target("b", 1600));
        d.0.borrow_mut().insert("a".into(), g);
        assert!(j.recover(&d).unwrap());
        assert_eq!(d.check(&b).unwrap(), b);
        assert!(!j.recover(&d).unwrap());
    }
    #[test]
    fn distinct_desktop_device_and_manual_changes() {
        let (j, d, g, b) = fixture();
        let desk = target("b", 1280);
        j.run(
            &d,
            &g,
            &desk,
            |_, _| Ok(()),
            || {
                assert_eq!(d.check(&g)?, g);
                let manual = target("a", 1366);
                d.set(&manual)?;
                assert_eq!(d.check(&g)?, manual);
                Ok(())
            },
        )
        .unwrap();
        assert_eq!(d.check(&b).unwrap(), b);
        assert_eq!(d.check(&desk).unwrap(), desk);
    }
}
