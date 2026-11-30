# CodyPets – Stand und Übergabe

Stand: 2026-11-30. Diese Datei dient dazu, in einer neuen Session genau hier weiterzumachen. Projektziel und Überblick stehen in [README.md](README.md).

## Endziel (Nutzersicht)
1. Nutzer lädt auf GitHub unter Releases den Installer (MSI/NSIS) herunter. Der installiert alles, **ohne dass der Nutzer Abhängigkeiten** (Node, Rust, Build-Tools) erfüllen muss. Rust/Node braucht nur die Entwicklung, nicht die Nutzer.
2. Einmalig in Claude Code das Plugin installieren (`/plugin marketplace add INoobieX/CodyPets`, dann `/plugin install codypets`).
3. Danach startet sich das Pet automatisch, sobald ein Claude-Code-Fenster/eine Session geöffnet wird (`SessionStart`-Hook startet die App, falls sie nicht läuft). Das Skript muss dafür die installierte App finden (Installationspfad, z. B. über Registry oder festen Pfad) und braucht kein Node auf dem Nutzer-Rechner, falls möglich (sonst Node-Abhängigkeit prüfen: Claude Code bringt Node selbst mit).

## Entscheidungen (schon getroffen)
- **Name:** CodyPets, Repo: https://github.com/INoobieX/CodyPets (lokaler Pfad je nach Rechner, z. B. `C:\Entwicklung\CodyPets`).
- **Stack:** Tauri 2 (Rust + Vite/TypeScript, kein Framework). Windows zuerst, macOS/Linux später.
- **Grafik:** Pixel-Art-Sprites, per Skript generiert (`tools/gen-pets.mjs`). Frame 18×18, 4 Frames, 5 Zustände: `idle`, `working`, `waiting`, `done`, `error`.
- **Anbindung:** Claude-Code-Hooks rufen ein Node-Skript auf, das per HTTP `POST 127.0.0.1:47821/event` an die App sendet. Verteilung später als Claude-Code-Plugin über einen GitHub-Marketplace, die App als Installer über GitHub Releases.
- **Zustandslogik:** pro `session_id` ein Zustand. „done“ fällt nach 20 s auf idle zurück, Klick aufs Pet quittiert nur dieses Pet.
- **Ein Pet pro Session (Branch `feature/multi-pets`):** Jede Session bekommt ein eigenes Pet. Das Hauptfenster (`pet`, Slot 0) ist der Controller (`app/src/pet.ts`) und kennt alle Sessions. Zwei Anordnungen, umschaltbar in den Einstellungen: **Reihe** (alle Pets nebeneinander in einem Fenster, zusammen verschiebbar) und **Einzeln** (pro weitere Session ein Fenster `pet-N` über `index.html?slot=N`, Position pro Slot in `localStorage`). Slot-Breite wächst mit der Pet-Größe, nach Größenänderung werden überlappende Einzelfenster wieder nebeneinander gesetzt (`fixOverlaps`). Maximal 12 Sessions.
- **Session-Name:** `plugin/scripts/notify.mjs` liest den automatischen Titel (`aiTitle`) aus den letzten 512 KB des Transkripts und sendet ihn als `session_title` mit. Bis es ihn gibt, gilt der Projektordner. Auf 32 Zeichen gekürzt (`MAX_NAME`), doppelte Namen werden nummeriert. Anzeige als Tooltip nach 0,6 s Hover. Manuelle Namen (`claude -n`) werden bewusst nicht gesondert behandelt.
- **Pet-Zuordnung:** Die erste Session bekommt das Lieblings-Pet (Auswahl in den Einstellungen), weitere bekommen andere, noch freie Pets, danach wiederholen sie sich. Pets: Cody plus vier Farbvarianten (Pinky, Minty, Sunny, Violet) per Farbtausch in `tools/gen-pets.mjs`.

## Erledigt
- [x] Git-Repo initialisiert, erster Commit `cec36a4`, auf GitHub gepusht, Tauri-Gerüst erzeugt und aufgeräumt.
- [x] `tools/gen-pets.mjs`: PNG-Encoder ohne Abhängigkeiten, Pet „Cody“ (Roboter), schreibt `pets/cody/sheet.png`, `pets/cody/pet.json` und `pets/index.json`.
- [x] `app/src-tauri/src/lib.rs`: Tray-Icon mit Menü (Einstellungen, Pet ein-/ausblenden, Beenden), Single-Instance, Window-State (nur Position, Settings ausgenommen), HTTP-Event-Server (`POST /event` → Tauri-Event `claude-event`, `GET /health`, Body max. 256 KB), Einstellungsfenster wird beim Schließen nur versteckt.
- [x] `app/src-tauri/tauri.conf.json`: Fenster `pet` (220×190, transparent, ohne Rahmen, always on top, ohne Taskleiste) und `settings` (520×640, anfangs versteckt). Capabilities für beide Fenster.
- [x] Frontend: `src/pet.ts` (Sprite-Animation, Sessions, Sprechblase, Drag per `startDragging`, Klick quittiert), `src/settings.ts` (Pet-Galerie, Größen-Slider, Test-Buttons, Verbindungsstatus), `src/shared.ts`, CSS, `index.html`, `settings.html`. Vite liefert `../pets` als `publicDir` aus, Multi-Page-Build.
- [x] `npm install` und `npx tsc --noEmit` laufen sauber.
- [x] Hooks erweitert: `PermissionRequest` (sofort „wartet“, `Notification` kommt 3–4 s später und wird bei „waiting“ ignoriert), `PreToolUse`/`PostToolUse`/`PostToolUseFailure`/`PermissionDenied` (zurück auf „arbeitet“).
- [x] Position des Pets wird nach dem Verschieben gespeichert (Command `save_pet_position`), Klick-Schwelle für Drag auf 8 px.
- [x] Sessions ohne Event werden aufgeräumt (30 min entfernt, „arbeitet/wartet“ nach 10 min auf idle).
- [x] Mehrere Pets pro Session (siehe Entscheidungen), Test-Buttons „+ Test-Session“ und „Test-Sessions beenden“ in den Einstellungen.
- [x] Pet-Fenster startet unsichtbar, erscheint mit der ersten Session und verschwindet nach der letzten (Checkbox in den Einstellungen, Standard an).

## Build-Stand (2026-11-30)
Linker-Problem gelöst: VS 2022 entfernt, in VS 2026 ist „Desktopentwicklung mit C++“ installiert (`msvcrt.lib` vorhanden). `cargo check` läuft fehlerfrei, `npm run tauri dev` startet die App, `GET /health` antwortet `codypets`, `POST /event` liefert 204 (UserPromptSubmit, Notification, Stop getestet). Optik laut Joshua „sieht echt gut aus“ (grober Eindruck, Details wie Fenstergröße bei Skalierung 7 stehen noch aus).

### Claude-Code-Anbindung (Stand Test)
- Plugin liegt in `plugin/`, Marketplace in `.claude-plugin/`, beide per `claude plugin validate` ok. Noch **nicht** global installiert.
- Headless-Test (`claude --plugin-dir ./plugin -p …` gegen Testlistener auf `CODYPETS_PORT=47822`): `SessionStart`, `UserPromptSubmit`, `Stop`, `SessionEnd` kommen mit gleicher `session_id` an.
- Interaktiver Test gegen die echte App läuft: `! claude` in dieser Session ist **nicht interaktiv** (Permission-Abfrage lässt sich nicht bestätigen). Test in einem normalen Terminal wiederholen: `cd <Repo-Ordner>; claude --plugin-dir ./plugin`, Prompt mit Tool (z. B. `sleep 8`).
- Bekanntes Problem: Nach Permission-Freigabe bleibt das Pet auf „waiting“ bis `Stop`, weil es kein Event für „Tool läuft weiter“ gibt. Lösung: `PostToolUse`-Hook (siehe unten), Entscheidung steht aus.

## Noch zu tun (in dieser Reihenfolge)

### 1. Zum Laufen bringen (MVP)
- [x] Linker-Problem gelöst, `cargo check` und `npm run tauri dev` laufen.
- [x] Rust-Code kompiliert ohne Fehler.
- [~] Optik prüfen (grob ok): Sieht Cody in allen 5 Zuständen gut aus? Passt die Fenstergröße 220×190 zu den Größen 3–7×? Das Fenster skaliert jetzt dynamisch (Slot-Breite und Höhe aus der Pet-Größe), mit Skalierung 7 prüfen.
- [x] Transparenz und Always-on-top unter Windows 11 ok.
- [x] Drag, Position merken und Always-on-top getestet (ok). Klick-Quittieren: Schwelle angepasst, erneut prüfen. Offen: Klick auf transparente Bereiche durchreichen?
- [ ] Mit `curl` Events senden (Beispiel in der README), danach die Test-Buttons der Settings-GUI.
- [x] `StopFailure` ist laut Doku ein echtes Hook-Event (API-Fehler beendet den Turn).

### 2. Claude-Code-Anbindung
- [x] (erledigt, noch nicht mit echter Session getestet) `plugin/scripts/notify.mjs`: liest Hook-JSON von stdin und sendet es per `POST` an `127.0.0.1:47821/event` (fire-and-forget, Timeout ca. 500 ms, darf Claude Code nie blockieren). Falls die App nicht läuft, App starten (nur bei `SessionStart`) und den Fehler still schlucken.
- [x] (erledigt, ohne SubagentStop) `plugin/hooks/hooks.json` mit `UserPromptSubmit`, `Notification`, `Stop`, `SessionStart`, `SessionEnd`, optional `SubagentStop`. Kommando über `${CLAUDE_PLUGIN_ROOT}` referenzieren.
- [x] (erledigt, `claude plugin validate` ok) `plugin/.claude-plugin/plugin.json` und `.claude-plugin/marketplace.json` im Repo-Root, damit `/plugin marketplace add` und `/plugin install codypets` funktionieren. Manifest-Format vorher in der Claude-Code-Doku prüfen.
- [x] Tool-Hooks (siehe oben). Offen: Falls Claude Code durch die zusätzlichen Node-Starts träge wird, Hooks asynchron stellen.
- [ ] Rust-Command oder Tray-Menüpunkt „Mit Claude Code verbinden“, der die Hooks in `~/.claude/settings.json` einträgt oder prüft (für Nutzer ohne Plugin). Vorhandene Einstellungen nicht überschreiben, sondern mergen.
- [ ] README: Installationszeile `/plugin install codypets --marketplace <owner>/<repo>` ergänzen (Validator warnt sonst).
- [x] Ende-zu-Ende-Test mit echter interaktiver Session (`claude --plugin-dir ./plugin`) bestätigt.
- [ ] App-Autostart durch den `SessionStart`-Hook: `notify.mjs` kennt die installierte App bisher nur über `CODYPETS_EXE`. Mit dem Installer den Installationspfad zuverlässig finden.

### 3. Sicherheit und Robustheit
- [x] Event-Server abgesichert: Token (256 Bit, `%APPDATA%\CodyPets\token` bzw. Entsprechung unter macOS/Linux, vom Hook-Skript gelesen und als `X-CodyPets-Token` gesendet), Anfragen mit `Origin`-Header (Browser) abgelehnt, nur `application/json`, Body max. 256 KB, pro Anfrage ein Thread (max. 16 gleichzeitig). Beispiel-`curl` in der README braucht jetzt den Token-Header.
- [x] CSP in `tauri.conf.json` gesetzt (`csp`/`devCsp`), Capabilities aufgeteilt (`default`, `pet-windows`, `pet-controller`): nur das Hauptfenster darf Fenster erzeugen/zerstören.
- [ ] Vor dem Release: `cargo audit`, Installer signieren, 2FA fürs GitHub-Konto, Marketplace-Repo absichern.
- [ ] Verhalten bei belegtem Port 47821 (Meldung in den Settings ist vorhanden, evtl. Fallback-Port).
- [x] Alte Sessions aufräumen.

### 4. Funktionsumfang und Polish
- [ ] Autostart (`tauri-plugin-autostart`), Schalter in den Settings.
- [ ] Sound bei „fertig“/„wartet“ (an/aus), optional Windows-Toast als Fallback.
- [ ] Einstellungen zentral in Rust persistieren statt in `localStorage` (Pet, Größe, Sound, Autostart).
- [ ] Echte weitere Pets (Katze, Geist …) mit eigener Figur statt Farbvarianten in `tools/gen-pets.mjs`, Pet-Pack-Format in `docs/` beschreiben.
- [x] Monitorgrenzen: Pet-Fenster lassen sich nicht mehr aus dem sichtbaren Bereich (Arbeitsbereich ohne Taskleiste) schieben, sie springen zurück (`clampWindow`). Einzelfenster werden bei Überlappung oder Randüberschreitung neu geordnet, am Rand mit Zeilenumbruch (`fixOverlaps`).
- [ ] Mehrere Pets mit echten parallelen Claude-Sessions und mit zwei Monitoren testen.
- [ ] Einstellungen (Layout, Lieblings-Pet, Größe, Slot-Positionen) liegen noch in `localStorage`, später zentral in Rust persistieren.
- [ ] Eigenes Tray-/App-Icon statt des Tauri-Standards.

### 5. Release
- [x] Root-`.gitignore`, erster Commit, GitHub-Repo angelegt.
- [ ] Installer (MSI/NSIS) per GitHub Actions bauen, Releases, Lizenz wählen.
- [ ] README mit Demo-GIF und Installationsanleitung finalisieren.
- [ ] macOS/Linux testen (Transparenz, Always-on-top, Tray).

## Hilfreiches für die nächste Session
- Rust-Befehle brauchen in dieser Umgebung ggf. `$env:Path += ";$env:USERPROFILE\.cargo\bin"` (PowerShell).
- Mit `!` ausgeführte Befehle laufen in der **Bash**, nicht in PowerShell. Für PowerShell-Syntax eine eigene PowerShell-Sitzung oder `powershell -Command "…"` verwenden.
- Sprites neu erzeugen: `node tools/gen-pets.mjs` im Repo-Root.
- Event-Format, das die App erwartet (Felder wie bei Claude-Code-Hooks): `{ "hook_event_name": "Stop", "session_id": "...", "cwd": "...", "message": "..." }`.
- Event-Name → Zustand: `SessionStart` = idle, `UserPromptSubmit` = working, `Notification` = waiting, `Stop` = done, `StopFailure` = error (ungeprüft), `SessionEnd` = Session entfernen.
- Wichtige Dateien: `app/src-tauri/src/lib.rs`, `app/src-tauri/tauri.conf.json`, `app/src/pet.ts`, `app/src/settings.ts`, `tools/gen-pets.mjs`.
