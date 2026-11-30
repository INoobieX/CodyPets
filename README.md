# CodyPets

Ein kleines Pixel-Art-Pet, das auf deinem Desktop sitzt und dir Bescheid gibt, wenn **Claude Code** mit einer Aufgabe fertig ist oder auf dich wartet.

Das Pet liegt immer im Vordergrund, lässt sich frei verschieben und reagiert live auf das, was in deinen Claude-Code-Sitzungen passiert. So kannst du in Ruhe etwas anderes tun, statt die Konsole im Auge zu behalten.

> Status: Frühe Version (nur Windows). Siehe [STATUS.md](STATUS.md).

## Installation (Windows)

1. **App installieren:** Auf der Seite [Releases](https://github.com/INoobieX/CodyPets/releases) die Datei `CodyPets_<Version>_x64-setup.exe` herunterladen und ausführen. Du brauchst weder Node noch Rust noch .NET, und keine Administratorrechte. Windows zeigt beim ersten Start vielleicht „Der Computer wurde durch Windows geschützt“, weil der Installer noch nicht signiert ist: **Weitere Informationen → Trotzdem ausführen**.
2. **Plugin in Claude Code installieren** (einmalig):
   ```
   /plugin marketplace add INoobieX/CodyPets
   /plugin install codypets --marketplace INoobieX/CodyPets
   ```
3. **Terminal einmal neu öffnen**, damit Claude Code den neuen PATH-Eintrag (`codypets-hook`) sieht.

Ab dann startet sich CodyPets mit jeder Claude-Code-Session von selbst: Das Pet erscheint, wenn eine Session beginnt, und verschwindet, wenn die letzte endet.

Deinstallieren: Windows-Einstellungen → Apps → CodyPets. Das Plugin entfernst du mit `/plugin uninstall codypets`.

## Was es kann

| Claude Code … | Das Pet … |
|---|---|
| bekommt einen Prompt | arbeitet (animiert, Denkpunkte) |
| braucht eine Erlaubnis oder wartet auf dich | winkt und zeigt ein „!“ mit Sprechblase |
| ist fertig | jubelt, Sprechblase „Projektname: fertig!“ |
| bricht mit Fehler ab | schaut betreten (Fehler-Zustand) |

- **Mehrere Sitzungen:** Pro Claude-Session wird ein Zustand geführt. Jede Session bekommt ein eigenes Pet (in einer Reihe oder als einzelne Fenster). Der Name der Session erscheint, wenn du kurz über das Pet hoverst.
- **Klick aufs Pet** quittiert „fertig“, „Fehler“ und „wartet“. Ziehen verschiebt es, die Position wird gespeichert.
- **Tray-Icon** mit Menü: Einstellungen, Pet ein-/ausblenden, Beenden.
- **Einstellungs-GUI:** Pet aussuchen, Größe ändern, Zustände testen, Verbindungsstatus zu Claude Code ansehen.
- **Pet-Packs:** Pets sind einfache Ordner mit Sprite-Sheet und `pet.json`, damit andere eigene Pets beisteuern können.

## So funktioniert es

```
Claude Code ──Hook──▶ codypets-hook ──HTTP POST──▶ CodyPets-App (127.0.0.1:47821)
 (Stop, Notification,   (kleines Programm,           │
  UserPromptSubmit …)    startet App bei Bedarf)    ▼
                                           Pet-Fenster + Tray + Settings
```

1. Claude Code ruft bei Events (Hooks) das kleine Programm `codypets-hook` auf und übergibt JSON per stdin (`session_id`, `cwd`, Event-Name …). Es wird mit der App installiert und liegt im PATH.
2. Das Programm schickt das Event mit einem Token an die lokale App und startet sie bei `SessionStart`, falls sie nicht läuft. Der Server lauscht nur auf Loopback.
3. Die App wertet die Events pro Session aus und animiert das Pet.

Das Plugin (Ordner `plugin/`) bringt nur die Hook-Konfiguration mit. Die App und das Hook-Programm kommen mit dem Installer.

## Projektstruktur

```
CodyPets/
├─ app/                 Tauri-2-App (Rust-Kern + Web-UI mit Vite/TypeScript)
│  ├─ src-tauri/        Tray, Fenster, Event-Server (tiny_http), Single-Instance, Hook-Programm (src/bin)
│  ├─ src/              Pet-Renderer (pet.ts) und Settings-GUI (settings.ts)
│  ├─ index.html        Pet-Fenster (transparent, always on top)
│  └─ settings.html     Einstellungsfenster
├─ pets/                Pet-Packs (cody/ mit pet.json + sheet.png, index.json)
├─ tools/gen-pets.mjs   Generiert die Pixel-Art-Sprites per Skript
├─ plugin/              Claude-Code-Plugin mit Hooks
└─ STATUS.md            Aktueller Stand und nächste Schritte
```

## Entwickeln

Voraussetzungen (Windows): Node 20+, Rust (`rustup`), Visual Studio mit Workload „Desktopentwicklung mit C++“ (MSVC + Windows SDK), WebView2.

```powershell
node tools/gen-pets.mjs        # Sprites neu erzeugen
cd app
npm install
npm run tauri dev              # App starten
```

Das Plugin braucht `codypets-hook` im PATH. Zum Entwickeln einmal `cargo build --bin codypets-hook` ausführen und `appsrc-tauri	argetdebug` in den PATH aufnehmen. Dann `claude --plugin-dir ./plugin`.

Installer bauen: `cd app; npm run tauri build` (Ergebnis unter `app/src-tauri/target/release/bundle/nsis`). Ein Release entsteht automatisch, wenn du ein Tag `v*` pushst (GitHub Action `.github/workflows/release.yml`).

Event von Hand senden (zum Testen ohne Claude Code):

Die App verlangt ein Token. Es liegt in der Datei `token` im Ordner `%APPDATA%\CodyPets` (macOS: `~/Library/Application Support/CodyPets`, Linux: `~/.config/CodyPets`):

```powershell
$t = (Get-Content "$env:APPDATA\CodyPets\token").Trim()
curl.exe -X POST http://127.0.0.1:47821/event -H "Content-Type: application/json" -H "X-CodyPets-Token: $t" -d '{\"hook_event_name\":\"Stop\",\"session_id\":\"x\",\"cwd\":\"C:\\demo\\projekt\"}'
```

## Eigenes Pet erstellen

Ein Pet ist ein Ordner in `pets/<id>/`:

- `sheet.png`: Sprite-Sheet. Zeilen sind Zustände (`idle`, `working`, `waiting`, `done`, `error`), Spalten sind Frames.
- `pet.json`: Name, Autor, Frame-Größe und je Zustand `row`, `frames`, `fps`.

`node tools/gen-pets.mjs` zeigt, wie Cody aus Pixel-Matrizen erzeugt wird. Das Format wird noch dokumentiert.

## Lizenz

MIT, siehe [LICENSE](LICENSE).
