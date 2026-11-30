# CodyPets – Stand und Übergabe

Stand: 2026-11-30. Diese Datei dient dazu, in einer neuen Session genau hier weiterzumachen. Projektziel und Überblick stehen in [README.md](README.md).

## Endziel (Nutzersicht)
1. Nutzer lädt auf GitHub unter Releases den Installer (MSI/NSIS) herunter. Der installiert alles, **ohne dass der Nutzer Abhängigkeiten** (Node, Rust, Build-Tools) erfüllen muss. Rust/Node braucht nur die Entwicklung, nicht die Nutzer.
2. Einmalig in Claude Code das Plugin installieren (`/plugin marketplace add INoobieX/CodyPets`, dann `/plugin install codypets`).
3. Danach startet sich das Pet automatisch, sobald ein Claude-Code-Fenster/eine Session geöffnet wird (`SessionStart`-Hook startet die App, falls sie nicht läuft). Das Skript muss dafür die installierte App finden (Installationspfad, z. B. über Registry oder festen Pfad) und braucht kein Node auf dem Nutzer-Rechner, falls möglich (sonst Node-Abhängigkeit prüfen: Claude Code bringt Node selbst mit).

## Nächster Schritt (hier weitermachen)
- **Repo neu angelegt (2026-11-30):** Die Historie wurde umgeschrieben (alle Autoren-/Committer-Mails auf die GitHub-Noreply-Adresse, vorher standen private und Firmen-Mail drin) und das Repo gelöscht und mit gleichem Namen neu angelegt. Damit sind die alten PRs #1/#2, der Tag `v0.1.0` und der Draft-Release **weg**. Die Action lief vorher grün (Node 24, `checkout@v7`, `setup-node@v7`, `tauri-action@v1`) und baute `CodyPets_0.1.0_x64-setup.exe` (1,60 MiB). **Nächster Release:** neu taggen (`git tag v0.1.0; git push origin v0.1.0`), Draft prüfen, veröffentlichen. Vorher offen: Empfehlungen (2FA, Branch-Schutz, Repo-Sichtbarkeit).
- Git-Konfiguration im Repo: `user.email` = `INoobieX@users.noreply.github.com`. In GitHub „Keep my email private“ und „Block command line pushes that expose my email“ aktivieren.
- Marketplace und Plugin sind auf Joshuas Rechner installiert (`/plugin marketplace add INoobieX/CodyPets`, `/plugin install codypets@codypets-marketplace`). Ob der Hook greift, ist noch offen: braucht den installierten Installer (`codypets-hook` im PATH), ein neues Terminal und eine neue Claude-Code-Session.
- **Erledigt (2026-11-30):** Installer aus dem Draft auf einer sauberen Hyper-V-VM (Windows 11 Dev-Image, ohne Rust/Node) getestet: Installation, App-Start, PATH-Eintrag `codypets-hook`, Hook-Aufruf, Autostart und Deinstallation funktionieren laut Joshua. Die Windows-Sandbox taugt nicht (WebView2-Bootstrapper scheitert mit `0x80040902`), Hyper-V ist der Weg.
- **Offen vor dem Veröffentlichen:** Bundle-ID entscheiden (siehe unten), danach Draft veröffentlichen.
- **Entschieden (2026-11-30):** Bundle-ID von `dev.codypets.app` auf `dev.codypets.desktop` geändert (Warnung wegen `.app`-Endung, relevant für macOS). Die alte Installation (Einstellungen, Autostart) gilt als andere App und muss einmal deinstalliert werden. Danach Draft und Tag `v0.1.0` löschen und neu taggen.
- **Bugfix (2026-11-30):** Der transparente Bereich über dem Pet fing Klicks ab. Jetzt fragt `pet.ts` (`updateClickThrough`) alle 50 ms die Mausposition ab und schaltet `setIgnoreCursorEvents` nur über einem Sprite aus. Von Joshua getestet, ok. Gehört in denselben Commit wie die Bundle-ID.
- Falls der WebView2-Bootstrapper bei Nutzern ohne Internet/mit Proxy scheitert: in `tauri.conf.json` `webviewInstallMode` auf den eingebetteten Installer umstellen (ca. 130 MB größer).
- `cargo audit` (2026-11-30): keine Lücken, 5 Warnungen (chrono, zbus_names, zvariant, zvariant_derive nicht gepflegt, sha2 0.11.2 yanked), kein Fix verfügbar.
- Das Release wird nur für Windows gebaut und ist nicht signiert (SmartScreen warnt). Der Workflow setzt bei manuellem Start (`workflow_dispatch`) den Branchnamen als Tag, also besser nur über Tags `v*` releasen.

## Release-Stand (v0.1.0, auf `master`)
- [x] **Hook-Programm statt Node:** `app/src-tauri/src/bin/codypets-hook.rs` ersetzt `notify.mjs` (gelöscht). Liest Hook-JSON, ergänzt `session_title`, sendet mit Token, startet bei `SessionStart` die App (`--background`) und wartet bis 4 s, damit das erste Event ankommt. `config.rs` teilen sich App und Hook.
- [x] **PATH statt fester Pfad:** Der NSIS-Installer (`app/src-tauri/windows/hooks.nsh`) trägt den Installationsordner in den Benutzer-PATH ein (REG_EXPAND_SZ bleibt erhalten) und entfernt ihn beim Deinstallieren. `plugin/hooks/hooks.json` ruft in Exec-Form `codypets-hook` auf (laut Doku wird in Exec-Form nur `${CLAUDE_PLUGIN_ROOT}` ersetzt, deshalb kein `%LOCALAPPDATA%`). `SessionStart` ist `async`, die anderen bleiben synchron, damit die Reihenfolge PreToolUse → PermissionRequest stimmt.
- [x] Installer: `npm run tauri build` erzeugt `CodyPets_0.1.0_x64-setup.exe` (ca. 1,6 MB, pro Benutzer, ohne Admin, WebView2-Bootstrapper). Cody-Icons (`tauri icon` aus `app-icon.png`, erzeugt von `tools/gen-pets.mjs`).
- [x] GitHub Action `.github/workflows/release.yml` (Tag `v*` → Draft-Release mit Installer), `LICENSE` (MIT), README mit Installationsanleitung.
- [x] **Auf sauberem Windows getestet** (Hyper-V-VM ohne Node und Rust): Installer, PATH-Eintrag, Hook, Autostart, Deinstallation ok.
- [x] Claude Code sieht den neuen PATH in einem neuen Terminal (VM-Test).
- [~] Release `v0.1.0`: getaggt, Draft mit Installer existiert, getestet, Veröffentlichung nach der Bundle-ID-Entscheidung offen. Installer signieren (SmartScreen), macOS/Linux später.

## Entscheidungen (schon getroffen)
- **Name:** CodyPets, Repo: https://github.com/INoobieX/CodyPets (lokaler Pfad je nach Rechner, z. B. `C:\Entwicklung\CodyPets`).
- **Stack:** Tauri 2 (Rust + Vite/TypeScript, kein Framework). Windows zuerst, macOS/Linux später.
- **Grafik:** Pixel-Art-Sprites, per Skript generiert (`tools/gen-pets.mjs`). Frame 18×18, 4 Frames, 5 Zustände: `idle`, `working`, `waiting`, `done`, `error`.
- **Anbindung:** Claude-Code-Hooks rufen das Rust-Programm `codypets-hook` auf, das per HTTP `POST 127.0.0.1:47821/event` an die App sendet. Verteilung später als Claude-Code-Plugin über einen GitHub-Marketplace, die App als Installer über GitHub Releases.
- **Zustandslogik:** pro `session_id` ein Zustand. „done“ fällt nach 20 s auf idle zurück, Klick aufs Pet quittiert nur dieses Pet.
- **Ein Pet pro Session (Branch `feature/multi-pets`):** Jede Session bekommt ein eigenes Pet. Das Hauptfenster (`pet`, Slot 0) ist der Controller (`app/src/pet.ts`) und kennt alle Sessions. Zwei Anordnungen, umschaltbar in den Einstellungen: **Reihe** (alle Pets nebeneinander in einem Fenster, zusammen verschiebbar) und **Einzeln** (pro weitere Session ein Fenster `pet-N` über `index.html?slot=N`, Position pro Slot in `localStorage`). Slot-Breite wächst mit der Pet-Größe, nach Größenänderung werden überlappende Einzelfenster wieder nebeneinander gesetzt (`fixOverlaps`). Maximal 12 Sessions.
- **Session-Name:** `codypets-hook` liest den automatischen Titel (`aiTitle`) aus den letzten 512 KB des Transkripts und sendet ihn als `session_title` mit. Bis es ihn gibt, gilt der Projektordner. Auf 32 Zeichen gekürzt (`MAX_NAME`), doppelte Namen werden nummeriert. Anzeige als Tooltip nach 0,6 s Hover. Manuelle Namen (`claude -n`) werden bewusst nicht gesondert behandelt.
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
- [x] README: Installationszeile ergänzt.
- [x] Ende-zu-Ende-Test mit echter interaktiver Session (`claude --plugin-dir ./plugin`) bestätigt.
- [x] App-Autostart durch den `SessionStart`-Hook: `codypets-hook` liegt neben `codypets.exe` und startet sie (siehe Release-Stand).

### 3. Sicherheit und Robustheit
- [x] Event-Server abgesichert: Token (256 Bit, `%APPDATA%\CodyPets\token` bzw. Entsprechung unter macOS/Linux, vom Hook-Skript gelesen und als `X-CodyPets-Token` gesendet), Anfragen mit `Origin`-Header (Browser) abgelehnt, nur `application/json`, Body max. 256 KB, pro Anfrage ein Thread (max. 16 gleichzeitig). Beispiel-`curl` in der README braucht jetzt den Token-Header.
- [x] CSP in `tauri.conf.json` gesetzt (`csp`/`devCsp`), Capabilities aufgeteilt (`default`, `pet-windows`, `pet-controller`): nur das Hauptfenster darf Fenster erzeugen/zerstören.
- [x] `cargo audit` ohne Lücken (2026-11-30).
- [ ] Vor dem Release: Installer signieren, 2FA fürs GitHub-Konto, Marketplace-Repo absichern.
- [ ] Verhalten bei belegtem Port 47821 (Meldung in den Settings ist vorhanden, evtl. Fallback-Port).
- [x] Alte Sessions aufräumen.

### 4. Funktionsumfang und Polish
- [x] Autostart (`tauri-plugin-autostart`): Schalter in den Einstellungen, Standard aus. Start mit `--background`, also unsichtbar im Tray. Im Dev-Modus trägt er den Debug-Build ein, zum Testen den Release-Build installieren.
- [ ] Sound bei „fertig“/„wartet“ (an/aus), optional Windows-Toast als Fallback.
- [ ] Einstellungen zentral in Rust persistieren statt in `localStorage` (Pet, Größe, Sound, Autostart).
- [ ] Echte weitere Pets (Katze, Geist …) mit eigener Figur statt Farbvarianten in `tools/gen-pets.mjs`, Pet-Pack-Format in `docs/` beschreiben.
- [x] Monitorgrenzen: Pet-Fenster lassen sich nicht mehr aus dem sichtbaren Bereich (Arbeitsbereich ohne Taskleiste) schieben, sie springen zurück (`clampWindow`). Einzelfenster werden bei Überlappung oder Randüberschreitung neu geordnet, am Rand mit Zeilenumbruch (`fixOverlaps`).
- [ ] Mehrere Pets mit echten parallelen Claude-Sessions und mit zwei Monitoren testen.
- [ ] Einstellungen (Layout, Lieblings-Pet, Größe, Slot-Positionen) liegen noch in `localStorage`, später zentral in Rust persistieren.
- [x] Eigenes Tray-/App-Icon (Cody).

### 5. Release
- [x] Root-`.gitignore`, erster Commit, GitHub-Repo angelegt.
- [x] Installer (NSIS) per GitHub Actions, Lizenz MIT (Releases: siehe Release-Stand).
- [ ] README mit Demo-GIF und Installationsanleitung finalisieren.
- [ ] macOS/Linux testen (Transparenz, Always-on-top, Tray).

## Hilfreiches für die nächste Session
- Rust-Befehle brauchen in dieser Umgebung ggf. `$env:Path += ";$env:USERPROFILE\.cargo\bin"` (PowerShell).
- Mit `!` ausgeführte Befehle laufen in der **Bash**, nicht in PowerShell. Für PowerShell-Syntax eine eigene PowerShell-Sitzung oder `powershell -Command "…"` verwenden.
- Sprites neu erzeugen: `node tools/gen-pets.mjs` im Repo-Root.
- Event-Format, das die App erwartet (Felder wie bei Claude-Code-Hooks): `{ "hook_event_name": "Stop", "session_id": "...", "cwd": "...", "message": "..." }`.
- Event-Name → Zustand: `SessionStart` = idle, `UserPromptSubmit` = working, `Notification` = waiting, `Stop` = done, `StopFailure` = error (ungeprüft), `SessionEnd` = Session entfernen.
- Wichtige Dateien: `app/src-tauri/src/lib.rs`, `app/src-tauri/tauri.conf.json`, `app/src/pet.ts`, `app/src/settings.ts`, `tools/gen-pets.mjs`.
