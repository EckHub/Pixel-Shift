#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod desktop;
mod displays;
mod games;

fn main() {
    tauri::Builder::default()
        .manage(desktop::Preferences::default())
        .setup(desktop::setup)
        .on_window_event(desktop::window_event)
        .invoke_handler(tauri::generate_handler![
            displays::read_monitors,
            desktop::preferences,
            desktop::startup,
            desktop::hardware,
            desktop::notify,
            desktop::minimize,
            games::scan_games,
            games::pick_game,
            games::inspect_files
        ])
        .run(tauri::generate_context!())
        .expect("Pixel Shift başlatılamadı");
}
