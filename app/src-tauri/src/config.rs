//! Gemeinsam von der App (lib.rs) und dem Hook-Programm (bin/codypets-hook.rs) genutzt.

use std::path::PathBuf;

/// Konfigurationsordner der App (hier liegt das Token, das auch das Hook-Skript liest).
pub fn config_dir() -> Option<PathBuf> {
    #[cfg(windows)]
    {
        std::env::var_os("APPDATA").map(|p| PathBuf::from(p).join("CodyPets"))
    }
    #[cfg(target_os = "macos")]
    {
        std::env::var_os("HOME").map(|h| PathBuf::from(h).join("Library/Application Support/CodyPets"))
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))
            .map(|p| p.join("CodyPets"))
    }
}
