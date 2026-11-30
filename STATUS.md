# CodyPets – Stand und Übergabe

Stand: 2026-11-30. Diese Datei dient dazu, in einer neuen Session genau hier weiterzumachen. Projektziel und Überblick stehen in [README.md](README.md).

## Entscheidungen (schon getroffen)
- **Name:** CodyPets, Ordner `C:\joshi_Entwicklung\CodyPets`.
- **Stack:** Tauri 2 (Rust + Vite/TypeScript, kein Framework). Windows zuerst, macOS/Linux später.
- **Grafik:** Pixel-Art-Sprites, per Skript generiert (`tools/gen-pets.mjs`). Frame 18×18, 4 Frames, 5 Zustände: `idle`, `working`, `waiting`, `done`, `error`.
- **Anbindung:** Claude-Code-Hooks rufen ein Node-Skript auf, das per HTTP `POST 127.0.0.1:47821/event` an die App sendet. Verteilung später als Claude-Code-Plugin über einen GitHub-Marketplace, die App als Installer über GitHub Releases.
- **Zustandslogik:** pro `session_id` ein Zustand, Priorität `waiting > error > working > done > idle`. „done“ fällt nach 20 s auf idle zurück, Klick aufs Pet quittiert.

## Erledigt
- [x] Git-Repo initialisiert (noch kein Commit), Tauri-Gerüst erzeugt und aufgeräumt.
- [x] `tools/gen-pets.mjs`: PNG-Encoder ohne Abhängigkeiten, Pet „Cody“ (Roboter), schreibt `pets/cody/sheet.png`, `pets/cody/pet.json` und `pets/index.json`.
- [x] `app/src-tauri/src/lib.rs`: Tray-Icon mit Menü (Einstellungen, Pet ein-/ausblenden, Beenden), Single-Instance, Window-State (nur Position, Settings ausgenommen), HTTP-Event-Server (`POST /event` → Tauri-Event `claude-event`, `GET /health`, Body max. 256 KB), Einstellungsfenster wird beim Schließen nur versteckt.
- [x] `app/src-tauri/tauri.conf.json`: Fenster `pet` (220×190, transparent, ohne Rahmen, always on top, ohne Taskleiste) und `settings` (520×640, anfangs versteckt). Capabilities für beide Fenster.
- [x] Frontend: `src/pet.ts` (Sprite-Animation, Sessions, Sprechblase, Drag per `startDragging`, Klick quittiert), `src/settings.ts` (Pet-Galerie, Größen-Slider, Test-Buttons, Verbindungsstatus), `src/shared.ts`, CSS, `index.html`, `settings.html`. Vite liefert `../pets` als `publicDir` aus, Multi-Page-Build.
- [x] `npm install` und `npx tsc --noEmit` laufen sauber.

## Build-Stand (2026-11-30)
Linker-Problem gelöst: VS 2022 entfernt, in VS 2026 ist „Desktopentwicklung mit C++“ installiert (`msvcrt.lib` vorhanden). `cargo check` läuft fehlerfrei, `npm run tauri dev` startet die App, `GET /health` antwortet `codypets`, `POST /event` liefert 204 (UserPromptSubmit, Notification, Stop getestet). Optik laut Joshua „sieht echt gut aus“ (grober Eindruck, Details wie Fenstergröße bei Skalierung 7 stehen noch aus).

### Claude-Code-Anbindung (Stand Test)
- Plugin liegt in `plugin/`, Marketplace in `.claude-plugin/`, beide per `claude plugin validate` ok. Noch **nicht** global installiert.
- Headless-Test (`claude --plugin-dir ./plugin -p …` gegen Testlistener auf `CODYPETS_PORT=47822`): `SessionStart`, `UserPromptSubmit`, `Stop`, `SessionEnd` kommen mit gleicher `session_id` an.
- Interaktiver Test gegen die echte App läuft: `! claude` in dieser Session ist **nicht interaktiv** (Permission-Abfrage lässt sich nicht bestätigen). Test in einem normalen Terminal wiederholen: `cd C:\joshi_Entwicklung\CodyPets; claude --plugin-dir ./plugin`, Prompt mit Tool (z. B. `sleep 8`).
- Bekanntes Problem: Nach Permission-Freigabe bleibt das Pet auf „waiting“ bis `Stop`, weil es kein Event für „Tool läuft weiter“ gibt. Lösung: `PostToolUse`-Hook (siehe unten), Entscheidung steht aus.

## Noch zu tun (in dieser Reihenfolge)

### 1. Zum Laufen bringen (MVP)
- [x] Linker-Problem gelöst, `cargo check` und `npm run tauri dev` laufen.
- [x] Rust-Code kompiliert ohne Fehler.
- [~] Optik prüfen (grob ok): Sieht Cody in allen 5 Zuständen gut aus? Passt die Fenstergröße 220×190 zu den Größen 3–7×? Das Fenster ist fest, bei Skalierung 7 plus Sprechblase wird es knapp, also Fenster dynamisch skalieren oder Slider begrenzen.
- [ ] Transparenz und Always-on-top unter Windows 11 prüfen, auch über Vollbild-Apps.
- [ ] Drag und Klick-Quittieren testen. Prüfen, ob der Klick auf transparente Bereiche durchgereicht werden soll.
- [ ] Mit `curl` Events senden (Beispiel in der README), danach die Test-Buttons der Settings-GUI.
- [x] `StopFailure` ist laut Doku ein echtes Hook-Event (API-Fehler beendet den Turn).

### 2. Claude-Code-Anbindung
- [x] (erledigt, noch nicht mit echter Session getestet) `plugin/scripts/notify.mjs`: liest Hook-JSON von stdin und sendet es per `POST` an `127.0.0.1:47821/event` (fire-and-forget, Timeout ca. 500 ms, darf Claude Code nie blockieren). Falls die App nicht läuft, App starten (nur bei `SessionStart`) und den Fehler still schlucken.
- [x] (erledigt, ohne SubagentStop) `plugin/hooks/hooks.json` mit `UserPromptSubmit`, `Notification`, `Stop`, `SessionStart`, `SessionEnd`, optional `SubagentStop`. Kommando über `${CLAUDE_PLUGIN_ROOT}` referenzieren.
- [x] (erledigt, `claude plugin validate` ok) `plugin/.claude-plugin/plugin.json` und `.claude-plugin/marketplace.json` im Repo-Root, damit `/plugin marketplace add` und `/plugin install codypets` funktionieren. Manifest-Format vorher in der Claude-Code-Doku prüfen.
- [ ] Optional `PostToolUse`: Nach einer Permission-Freigabe soll das Pet wieder auf „arbeitet“ gehen. Kostet pro Toolaufruf einen Node-Start, daher erst messen.
- [ ] Rust-Command oder Tray-Menüpunkt „Mit Claude Code verbinden“, der die Hooks in `~/.claude/settings.json` einträgt oder prüft (für Nutzer ohne Plugin). Vorhandene Einstellungen nicht überschreiben, sondern mergen.
- [ ] README: Installationszeile `/plugin install codypets --marketplace <owner>/<repo>` ergänzen (Validator warnt sonst).
- [ ] Ende-zu-Ende-Test mit einer echten Claude-Code-Session: Hooks teilweise bestätigt (headless), interaktiver Test in normalem Terminal steht aus.

### 3. Sicherheit und Robustheit
- [ ] Token für den Event-Server (Datei im App-Config-Verzeichnis, vom Hook-Skript gelesen), damit nicht beliebige lokale Prozesse Events einspeisen.
- [ ] Verhalten bei belegtem Port 47821 (Meldung in den Settings ist vorhanden, evtl. Fallback-Port).
- [ ] Alte Sessions aufräumen (z. B. nach mehreren Stunden ohne Event).

### 4. Funktionsumfang und Polish
- [ ] Autostart (`tauri-plugin-autostart`), Schalter in den Settings.
- [ ] Sound bei „fertig“/„wartet“ (an/aus), optional Windows-Toast als Fallback.
- [ ] Einstellungen zentral in Rust persistieren statt in `localStorage` (Pet, Größe, Sound, Autostart).
- [ ] 2–4 weitere Pets (Katze, Geist …) in `tools/gen-pets.mjs`, Pet-Pack-Format in `docs/` beschreiben.
- [ ] Eigenes Tray-/App-Icon statt des Tauri-Standards.

### 5. Release
- [ ] Root-`.gitignore` (u. a. `app/node_modules`, `app/dist`, `app/src-tauri/target`), erster Commit.
- [ ] GitHub-Repo anlegen, Installer (MSI/NSIS) per GitHub Actions bauen, Releases, Lizenz wählen.
- [ ] README mit Demo-GIF und Installationsanleitung finalisieren.
- [ ] macOS/Linux testen (Transparenz, Always-on-top, Tray).

## Hilfreiches für die nächste Session
- Rust-Befehle brauchen in dieser Umgebung ggf. `$env:Path += ";$env:USERPROFILE\.cargo\bin"` (PowerShell).
- Mit `!` ausgeführte Befehle laufen in der **Bash**, nicht in PowerShell. Für PowerShell-Syntax eine eigene PowerShell-Sitzung oder `powershell -Command "…"` verwenden.
- Sprites neu erzeugen: `node tools/gen-pets.mjs` im Repo-Root.
- Event-Format, das die App erwartet (Felder wie bei Claude-Code-Hooks): `{ "hook_event_name": "Stop", "session_id": "...", "cwd": "...", "message": "..." }`.
- Event-Name → Zustand: `SessionStart` = idle, `UserPromptSubmit` = working, `Notification` = waiting, `Stop` = done, `StopFailure` = error (ungeprüft), `SessionEnd` = Session entfernen.
- Wichtige Dateien: `app/src-tauri/src/lib.rs`, `app/src-tauri/tauri.conf.json`, `app/src/pet.ts`, `app/src/settings.ts`, `tools/gen-pets.mjs`.
