mod config;

use config::config_dir;
use std::io::Read;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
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

/// Größtes erlaubtes Event (Body) in Bytes.
const MAX_BODY: usize = 256 * 1024;
/// Gleichzeitig bearbeitete Anfragen; weitere bekommen 503 (schützt vor hängenden Clients).
const MAX_ACTIVE: usize = 16;

/// Liest das Zugriffs-Token oder legt es (zufällig, 256 Bit) neu an.
fn load_or_create_token() -> Option<String> {
    let dir = config_dir()?;
    let path = dir.join("token");
    if let Ok(t) = std::fs::read_to_string(&path) {
        let t = t.trim().to_string();
        if t.len() == 64 && t.chars().all(|c| c.is_ascii_hexdigit()) {
            return Some(t);
        }
    }
    let mut buf = [0u8; 32];
    getrandom::fill(&mut buf).ok()?;
    let token: String = buf.iter().map(|b| format!("{b:02x}")).collect();
    std::fs::create_dir_all(&dir).ok()?;
    std::fs::write(&path, &token).ok()?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Some(token)
}

/// Vergleich ohne frühen Abbruch (kein Zeit-Seitenkanal).
fn token_eq(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn header<'a>(req: &'a tiny_http::Request, name: &'static str) -> Option<&'a str> {
    req.headers().iter().find(|h| h.field.equiv(name)).map(|h| h.value.as_str())
}

fn respond(req: tiny_http::Request, code: u16) {
    let _ = req.respond(tiny_http::Response::empty(code));
}

fn handle_request(app: &AppHandle, token: &str, mut req: tiny_http::Request) {
    let path = req.url().split('?').next().unwrap_or("").to_string();
    let is_post = req.method() == &tiny_http::Method::Post;
    match (is_post, path.as_str()) {
        (true, "/event") => {
            // Browser senden immer einen Origin-Header: Webseiten dürfen keine Events einspeisen.
            if header(&req, "Origin").is_some() {
                return respond(req, 403);
            }
            if !header(&req, "X-CodyPets-Token").is_some_and(|t| token_eq(t, token)) {
                return respond(req, 401);
            }
            if !header(&req, "Content-Type").is_some_and(|c| c.starts_with("application/json")) {
                return respond(req, 415);
            }
            if req.body_length().is_some_and(|n| n > MAX_BODY) {
                return respond(req, 413);
            }
            let mut body = String::new();
            let _ = req.as_reader().take(MAX_BODY as u64).read_to_string(&mut body);
            match serde_json::from_str::<serde_json::Value>(&body) {
                Ok(v) => {
                    let _ = app.emit("claude-event", v);
                    respond(req, 204);
                }
                Err(_) => respond(req, 400),
            }
        }
        (false, "/health") => {
            let _ = req.respond(tiny_http::Response::from_string("codypets"));
        }
        _ => respond(req, 404),
    }
}

/// Kleiner HTTP-Server (nur Loopback). Nimmt `POST /event` mit JSON und Token entgegen und
/// leitet den Body als Tauri-Event `claude-event` an die Fenster weiter.
fn spawn_event_server(app: AppHandle) {
    thread::spawn(move || {
        let Some(token) = load_or_create_token() else {
            eprintln!("CodyPets: Token konnte nicht angelegt werden, Event-Server startet nicht.");
            return;
        };
        let addr = format!("127.0.0.1:{EVENT_PORT}");
        let server = match tiny_http::Server::http(&addr) {
            Ok(s) => s,
            Err(e) => {
                eprintln!("CodyPets: Event-Server konnte {addr} nicht binden: {e}");
                return;
            }
        };
        let active = Arc::new(AtomicUsize::new(0));
        for req in server.incoming_requests() {
            if active.load(Ordering::SeqCst) >= MAX_ACTIVE {
                respond(req, 503);
                continue;
            }
            active.fetch_add(1, Ordering::SeqCst);
            let (app, token, active) = (app.clone(), token.clone(), active.clone());
            // Pro Anfrage ein Thread: ein hängender Client blockiert nicht die anderen.
            thread::spawn(move || {
                handle_request(&app, &token, req);
                active.fetch_sub(1, Ordering::SeqCst);
            });
        }
    });
}

#[tauri::command]
fn event_port() -> u16 {
    EVENT_PORT
}

/// Ist der Start mit Windows (bzw. Login) eingerichtet?
#[tauri::command]
fn autostart_enabled(app: AppHandle) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().unwrap_or(false)
}

/// Start mit Windows ein-/ausschalten. Die App startet dann mit --background (unsichtbar im Tray).
#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    use tauri_plugin_autostart::ManagerExt;
    let launch = app.autolaunch();
    if enabled { launch.enable() } else { launch.disable() }.map_err(|e| e.to_string())
}

#[tauri::command]
fn save_pet_position(app: AppHandle) {
    use tauri_plugin_window_state::{AppHandleExt, StateFlags};
    let _ = app.save_window_state(StateFlags::POSITION);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            // Zweiter Start durch den Nutzer (Startmenü): Einstellungen zeigen.
            // Der Hook startet die App mit --background und soll nichts aufpoppen lassen.
            if !args.iter().any(|a| a == "--background") {
                show_settings(app);
            }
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
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--background"]),
        ))
        .invoke_handler(tauri::generate_handler![event_port, save_pet_position, autostart_enabled, set_autostart])
        .setup(|app| {
            let handle = app.handle().clone();

            let settings_item = MenuItemBuilder::with_id("settings", "Einstellungen…").build(app)?;
            let toggle_item = MenuItemBuilder::with_id("toggle", "Pet ein-/ausblenden").build(app)?;
            let quit_item = MenuItemBuilder::with_id("quit", "Beenden").build(app)?;
            let menu = MenuBuilder::new(app)
                .items(&[&settings_item, &toggle_item, &quit_item])
                .build()?;

            TrayIconBuilder::with_id("main")
                .icon(tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?)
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

            // Normaler Start (Startmenü, Installer): Einstellungen zeigen, damit man sieht, dass die App läuft.
            // Der Hook startet mit --background: dann bleibt die App unsichtbar im Tray, bis eine Session läuft.
            if !std::env::args().any(|a| a == "--background") {
                show_settings(app.handle());
            }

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
