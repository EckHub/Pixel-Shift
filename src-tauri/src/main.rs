#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod displays;

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![displays::read_monitors])
        .run(tauri::generate_context!())
        .expect("Pixel Shift başlatılamadı");
}
