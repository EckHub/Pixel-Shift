pub mod safety;
use crate::{
    desktop,
    displays::{Target, Windows},
    games::launch::Plan,
};
use safety::{Journal, Watchdog};
use std::{
    path::PathBuf,
    sync::Mutex,
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, State};

#[derive(serde::Deserialize)]
pub struct Request {
    id: String,
    exe: PathBuf,
    source: Option<String>,
    game: Target,
    desktop: Target,
}

#[derive(Clone, Default, serde::Serialize)]
pub struct Status {
    token: String,
    id: String,
    monitor: String,
    phase: String,
    message: String,
    seconds: u64,
    remaining: u64,
    #[serde(skip)]
    answer: Option<bool>,
}

#[derive(Default)]
pub struct Engine(Mutex<Status>);
impl Engine {
    fn state(&self) -> std::sync::MutexGuard<'_, Status> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
    pub fn busy(&self) -> bool {
        self.state().busy()
    }
    fn begin(&self, id: &str, monitor: &str) -> Result<(), String> {
        let mut state = self.state();
        if state.busy() {
            return Err("Devam eden bir oyun veya ekran işlemi var.".into());
        }
        *state = Status {
            token: format!(
                "{}-{}",
                std::process::id(),
                SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_nanos()
            ),
            id: id.into(),
            monitor: monitor.into(),
            phase: "preparing".into(),
            message: "Monitörler ve oyun dosyası kontrol ediliyor…".into(),
            ..Default::default()
        };
        Ok(())
    }
    fn phase(&self, phase: &str, message: &str) {
        let mut s = self.state();
        s.phase = phase.into();
        s.message = message.into();
        s.answer = None;
        s.remaining = 0;
    }
    fn confirm(&self, desktop: bool, limit: Duration) -> Result<(), String> {
        self.phase(
            if desktop {
                "confirmDesktop"
            } else {
                "confirmGame"
            },
            if desktop {
                "Masaüstü görüntüsü düzgün mü?"
            } else {
                "Oyun ekranı düzgün görünüyor mu?"
            },
        );
        let start = Instant::now();
        loop {
            {
                let mut state = self.state();
                let left = limit.saturating_sub(start.elapsed());
                if left.is_zero() {
                    return Err("Görüntü onayı zaman aşımına uğradı.".into());
                }
                state.remaining = left.as_secs_f64().ceil() as u64;
                match state.answer {
                    Some(true) => return Ok(()),
                    Some(false) => return Err("Ekran değişikliği iptal edildi.".into()),
                    None => (),
                }
            }
            thread::sleep(Duration::from_millis(80));
        }
    }
}
impl Status {
    fn busy(&self) -> bool {
        !matches!(self.phase.as_str(), "" | "finished" | "failed")
    }
    fn respond(&mut self, token: &str, phase: &str, accept: bool) -> Result<(), String> {
        if token != self.token
            || phase != self.phase
            || self.answer.is_some()
            || !(matches!(phase, "confirmGame" | "confirmDesktop")
                || (phase == "waiting" && !accept))
        {
            return Err("Bu işlem artık geçerli değil.".into());
        }
        self.answer = Some(accept);
        Ok(())
    }
}

#[tauri::command]
pub fn session_status(engine: State<Engine>) -> Status {
    engine.state().clone()
}

#[tauri::command]
pub fn session_response(
    engine: State<Engine>,
    token: String,
    phase: String,
    accept: bool,
) -> Result<(), String> {
    engine.state().respond(&token, &phase, accept)
}

fn recover() -> Result<bool, String> {
    Journal::open()?.recover(&Windows)
}

pub fn startup(app: &AppHandle) {
    let engine = app.state::<Engine>();
    match recover() {
        Ok(false) => (),
        result => {
            let _ = engine.begin("", "");
            match result {
                Ok(_) => engine.phase("finished", "Yarım kalan ekran işlemi geri alındı."),
                Err(e) => engine.phase("failed", &e),
            }
        }
    }
}

#[tauri::command]
pub async fn retry_recovery(engine: State<'_, Engine>) -> Result<bool, String> {
    if engine.busy() {
        return Err("Önce etkin oturumun bitmesini bekleyin.".into());
    }
    recover()
}

#[tauri::command]
pub fn start_session(
    app: AppHandle,
    engine: State<Engine>,
    request: Request,
) -> Result<(), String> {
    if request.id.is_empty() {
        return Err("Oyun kimliği eksik.".into());
    }
    engine.begin(&request.id, &request.game.monitor)?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Engine>();
        let result =
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| run(&app, &state, request)))
                .unwrap_or_else(|_| {
                    Err(
                        "Oturum beklenmedik biçimde sonlandı. Ekran korumasını kontrol edin."
                            .into(),
                    )
                });
        match result {
            Ok(()) => state.phase("finished", "Oyun kapandı. Masaüstü profili doğrulandı."),
            Err(e) => state.phase("failed", &e),
        }
        desktop::show(&app);
    });
    Ok(())
}

fn run(app: &AppHandle, engine: &Engine, request: Request) -> Result<(), String> {
    let journal = Journal::open()?;
    let plan = Plan::prepare(request.source.as_deref(), &request.exe)?;
    let guard = Watchdog::arm()?;
    let mut abnormal_exit = false;
    let result = journal.run(
        &Windows,
        &request.game,
        &request.desktop,
        |target, restoring| {
            desktop::show(app);
            engine.confirm(restoring, Duration::from_secs(15))?;
            if Windows::current(&target.monitor)? != *target {
                return Err("Görüntü onayı sırasında ekran modu değişti.".into());
            }
            Ok(())
        },
        || {
            engine.phase(
                "waiting",
                "Gerçek oyun süreci bekleniyor. Başlatıcıda gerekirse oturum açın.",
            );
            let mut process = plan.launch(|| {
                if engine.state().answer == Some(false) {
                    return Err("Süreç bekleme iptal edildi. Başlatıcı açık kalabilir.".into());
                }
                Windows::current(&request.game.monitor)?;
                Ok(())
            })?;
            let started = Instant::now();
            thread::sleep(Duration::from_millis(600));
            if process.ended()? {
                return Err("Oyun başlatıldıktan hemen sonra kapandı.".into());
            }
            engine.phase("playing", "Oyun çalışıyor");
            if desktop::on_game_started(app).is_err() {
                engine.state().message = "Oyun çalışıyor. Tepsiye küçültülemedi.".into();
            }
            let mut last = Instant::now();
            while !process.ended()? {
                engine.state().seconds = started.elapsed().as_secs();
                if last.elapsed() >= Duration::from_secs(3) {
                    // Observe only. Never fight a game's own fullscreen transition or a manual change.
                    let message = match Windows::current(&request.game.monitor) {
                        Err(_) => "Oyun ekranı bağlı değil. Masaüstüne dönüş için tekrar bağlayın.",
                        Ok(current) if current != request.game => {
                            "Ekran modu değişti. Oyun bitene kadar korunuyor."
                        }
                        _ => "Oyun çalışıyor",
                    };
                    engine.state().message = message.into();
                    last = Instant::now();
                }
                thread::sleep(Duration::from_millis(200));
            }
            if let Some(seconds) = process.completed_seconds() {
                // Limit wall-clock corrections to the measured process lifetime plus polling delay.
                engine.state().seconds = seconds.min(started.elapsed().as_secs() + 1);
            }
            abnormal_exit = process.failed();
            engine.phase("restoring", "Masaüstü profiline dönülüyor…");
            Ok(())
        },
    );
    guard.disarm();
    result?;
    if abnormal_exit {
        return Err("Oyun hata koduyla kapandı. Masaüstü profili doğrulandı.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn timeout_and_stale_confirmations_block_launch() {
        let engine = Engine::default();
        engine.begin("a", "m").unwrap();
        assert!(engine.begin("b", "m").is_err());
        assert!(engine.confirm(false, Duration::from_millis(30)).is_err());
        let token = engine.state().token.clone();
        engine.phase("confirmDesktop", "test");
        assert!(engine.state().respond(&token, "confirmGame", true).is_err());
        assert!(engine
            .state()
            .respond("stale", "confirmDesktop", true)
            .is_err());
        engine
            .state()
            .respond(&token, "confirmDesktop", false)
            .unwrap();
        assert!(engine
            .state()
            .respond(&token, "confirmDesktop", true)
            .is_err());
        engine.phase("failed", "test");
        engine.begin("b", "m").unwrap();
    }
}
