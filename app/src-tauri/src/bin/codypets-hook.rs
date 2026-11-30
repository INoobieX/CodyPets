//! Hook-Programm für Claude Code: liest das Hook-JSON von stdin und reicht es an die CodyPets-App weiter.
//! Ersetzt das frühere Node-Skript, damit beim Nutzer nichts außer CodyPets installiert sein muss.
//!
//! Darf Claude Code nie blockieren oder stören: kurze Timeouts, keine Ausgabe, Exit-Code immer 0.
#[path = "../config.rs"]
mod config;

use std::io::{Read, Seek, SeekFrom, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::time::{Duration, Instant};

const DEFAULT_PORT: u16 = 47821;
const TIMEOUT: Duration = Duration::from_millis(500);
/// So lange wird auf eine frisch gestartete App gewartet, damit das erste Event nicht verloren geht.
const START_WAIT: Duration = Duration::from_secs(4);

fn port() -> u16 {
    std::env::var("CODYPETS_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(DEFAULT_PORT)
}

fn read_token() -> String {
    config::config_dir()
        .and_then(|d| std::fs::read_to_string(d.join("token")).ok())
        .map(|t| t.trim().to_string())
        .unwrap_or_default()
}

/// Letzter automatischer Session-Titel (`"aiTitle":"…"`) aus dem Ende des Transkripts.
fn read_title(path: &str) -> Option<String> {
    let mut f = std::fs::File::open(path).ok()?;
    let size = f.metadata().ok()?.len();
    let len = size.min(512 * 1024);
    f.seek(SeekFrom::Start(size - len)).ok()?;
    let mut buf = Vec::with_capacity(len as usize);
    f.take(len).read_to_end(&mut buf).ok()?;
    let text = String::from_utf8_lossy(&buf);
    let key = "\"aiTitle\":\"";
    let start = text.rfind(key)? + key.len();
    let rest = &text[start..];
    let mut end = None;
    let mut escaped = false;
    for (i, c) in rest.char_indices() {
        if escaped {
            escaped = false;
        } else if c == '\\' {
            escaped = true;
        } else if c == '"' {
            end = Some(i);
            break;
        }
    }
    serde_json::from_str::<String>(&format!("\"{}\"", &rest[..end?])).ok().filter(|t| !t.is_empty())
}

/// Einfacher HTTP/1.1-POST an die App (nur Loopback). Gibt true zurück, wenn die App das Event angenommen hat.
fn post(body: &str, token: &str) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port()));
    let Ok(mut s) = TcpStream::connect_timeout(&addr, TIMEOUT) else {
        return false;
    };
    let _ = s.set_read_timeout(Some(TIMEOUT));
    let _ = s.set_write_timeout(Some(TIMEOUT));
    let req = format!(
        "POST /event HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nX-CodyPets-Token: {token}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    if s.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut head = [0u8; 16];
    let n = s.read(&mut head).unwrap_or(0);
    // "HTTP/1.1 204" -> angenommen
    n >= 12 && head.starts_with(b"HTTP/1.1 2")
}

/// Pfad zur App: `CODYPETS_EXE`, sonst `codypets(.exe)` neben diesem Programm.
fn app_path() -> Option<PathBuf> {
    if let Some(p) = std::env::var_os("CODYPETS_EXE").map(PathBuf::from) {
        if p.exists() {
            return Some(p);
        }
    }
    let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    let exe = dir.join(if cfg!(windows) { "codypets.exe" } else { "codypets" });
    exe.exists().then_some(exe)
}

fn start_app() -> bool {
    let Some(exe) = app_path() else {
        return false;
    };
    let mut cmd = std::process::Command::new(exe);
    cmd.arg("--background");
    cmd.stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW: die App überlebt das Terminal.
        cmd.creation_flags(0x0000_0008 | 0x0000_0200 | 0x0800_0000);
    }
    cmd.spawn().is_ok()
}

fn main() {
    let mut raw = String::new();
    if std::io::stdin().read_to_string(&mut raw).is_err() || raw.trim().is_empty() {
        return;
    }
    let Ok(mut evt) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return;
    };
    if let Some(title) = evt.get("transcript_path").and_then(|p| p.as_str()).and_then(read_title) {
        evt["session_title"] = serde_json::Value::String(title);
    }
    let body = evt.to_string();
    let token = read_token();

    if post(&body, &token) {
        return;
    }
    // App läuft nicht: bei SessionStart starten und das Event nachreichen, sobald sie lauscht.
    if evt.get("hook_event_name").and_then(|e| e.as_str()) == Some("SessionStart") && start_app() {
        let begin = Instant::now();
        while begin.elapsed() < START_WAIT {
            std::thread::sleep(Duration::from_millis(250));
            // Das Token entsteht erst beim ersten App-Start, deshalb jedes Mal neu lesen.
            if post(&body, &read_token()) {
                return;
            }
        }
    }
}
