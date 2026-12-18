#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod desktop;
mod displays;
mod games;
mod session;

fn main() {
    if std::env::args_os()
        .nth(1)
        .is_some_and(|v| v == "--display-watchdog")
    {
        return session::safety::watch();
    }
    tauri::Builder::default()
        .manage(desktop::Preferences::default())
        .manage(session::Engine::default())
        .setup(desktop::setup)
        .on_window_event(desktop::window_event)
        .invoke_handler(tauri::generate_handler![
            displays::read_monitors,
            desktop::preferences,
            desktop::windows_language,
            desktop::set_language,
            desktop::startup,
            desktop::hardware,
            desktop::notify,
            desktop::minimize,
            session::start_session,
            session::session_status,
            session::session_response,
            session::retry_recovery,
            games::scan_games,
            games::pick_game,
            games::inspect_files
        ])
        .run(tauri::generate_context!())
        .expect("Pixel Shift başlatılamadı");
}
