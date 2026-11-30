use std::io::Read;
use std::thread;

use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WindowEvent};

/// Fester lokaler Port, auf dem die Claude-Code-Hooks ihre Events abliefern.
pub const EVENT_PORT: u16 = 47821;

fn show_settings(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn toggle_pet(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("pet") {
        if w.is_visible().unwrap_or(true) {
            let _ = w.hide();
        } else {
            let _ = w.show();
        }
    }
}

/// Kleiner HTTP-Server (nur Loopback). Nimmt `POST /event` mit JSON entgegen und
/// leitet den Body unverändert als Tauri-Event `claude-event` an die Fenster weiter.
fn spawn_event_server(app: AppHandle) {
    thread::spawn(move || {
        let addr = format!("127.0.0.1:{EVENT_PORT}");
        let server = match tiny_http::Server::http(&addr) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("CodyPets: Event-Server konnte {addr} nicht binden: {e}");
                return;
            }
        };
        for mut req in server.incoming_requests() {
            let path = req.url().split('?').next().unwrap_or("").to_string();
            let is_post = req.method() == &tiny_http::Method::Post;
            match (is_post, path.as_str()) {
                (true, "/event") => {
                    let mut body = String::new();
                    // Body begrenzen, damit niemand den Prozess mit riesigen Payloads füllt.
                    let _ = req.as_reader().take(256 * 1024).read_to_string(&mut body);
                    match serde_json::from_str::<serde_json::Value>(&body) {
                        Ok(v) => {
                            let _ = app.emit("claude-event", v);
                            let _ = req.respond(tiny_http::Response::empty(204));
                        }
                        Err(_) => {
                            let _ = req.respond(tiny_http::Response::empty(400));
                        }
                    }
                }
                (false, "/health") => {
                    let _ = req.respond(tiny_http::Response::from_string("codypets"));
                }
                _ => {
                    let _ = req.respond(tiny_http::Response::empty(404));
                }
            }
        }
    });
}

#[tauri::command]
fn event_port() -> u16 {
    EVENT_PORT
}

#[tauri::command]
fn save_pet_position(app: AppHandle) {
    use tauri_plugin_window_state::{AppHandleExt, StateFlags};
    let _ = app.save_window_state(StateFlags::POSITION);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // Zweiter Start (z. B. durch den Hook-Client): nur die Einstellungen zeigen.
            show_settings(app);
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(tauri_plugin_window_state::StateFlags::POSITION)
                .with_denylist(&[
                    "settings", "pet-1", "pet-2", "pet-3", "pet-4", "pet-5", "pet-6", "pet-7", "pet-8", "pet-9",
                    "pet-10", "pet-11",
                ])
                .build(),
        )
        .invoke_handler(tauri::generate_handler![event_port, save_pet_position])
        .setup(|app| {
            let handle = app.handle().clone();

            let settings_item = MenuItemBuilder::with_id("settings", "Einstellungen…").build(app)?;
            let toggle_item = MenuItemBuilder::with_id("toggle", "Pet ein-/ausblenden").build(app)?;
            let quit_item = MenuItemBuilder::with_id("quit", "Beenden").build(app)?;
            let menu = MenuBuilder::new(app)
                .items(&[&settings_item, &toggle_item, &quit_item])
                .build()?;

            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().cloned().expect("kein App-Icon"))
                .tooltip("CodyPets")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "settings" => show_settings(app),
                    "toggle" => toggle_pet(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_settings(tray.app_handle());
                    }
                })
                .build(app)?;

            spawn_event_server(handle);
            Ok(())
        })
        .on_window_event(|window, event| {
            // Einstellungsfenster nur verstecken, nicht schließen.
            if window.label() == "settings" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
