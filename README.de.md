<div align="center">

# CodyPets

<img src="docs/img/pets.gif" alt="Cody und seine Farbvarianten Minty, Pinky, Sunny und Violet" width="612">

[English](README.md) · **Deutsch**

**Ein kleines Pixel-Art-Pet auf deinem Desktop, das dir Bescheid gibt, wenn [Claude Code](https://claude.com/claude-code) fertig ist oder auf dich wartet.**

</div>

Das Pet liegt immer im Vordergrund, lässt sich frei verschieben und reagiert live auf das, was in deinen Claude-Code-Sitzungen passiert. So kannst du in Ruhe etwas anderes tun, statt die Konsole im Auge zu behalten.

## Einrichtung in 2 Schritten (Windows)

**1. App herunterladen und installieren**
&nbsp;&nbsp;&nbsp;&nbsp;➜ [**CodyPets_x64-setup.exe von der neuesten Release laden**](https://github.com/INoobieX/CodyPets/releases/latest) und ausführen. Keine Administratorrechte, kein Node, kein Rust nötig.

**2. Plugin in Claude Code installieren** (einmalig)

```
/plugin marketplace add INoobieX/CodyPets
/plugin install codypets@codypets-marketplace
```

Danach einmal ein neues Terminal öffnen. Ab jetzt erscheint das Pet automatisch, sobald du eine Claude-Code-Session startest, und verschwindet, wenn die letzte endet.

> **Hinweis:** Der Installer ist noch nicht signiert. Windows zeigt dann „Der Computer wurde durch Windows geschützt“: **Weitere Informationen → Trotzdem ausführen**.
> Deinstallieren: Windows-Einstellungen → Apps → CodyPets, und in Claude Code `/plugin uninstall codypets`.
>
> Status: Frühe Version, nur Windows. Siehe [STATUS.md](STATUS.md).

## Was es kann

| Das Pet | Wenn Claude Code … |
|:---:|---|
| <img src="docs/img/cody-idle.gif" width="72" alt="Cody ruht"> | **bereit ist**: Cody ruht sich aus. |
| <img src="docs/img/cody-working.gif" width="72" alt="Cody arbeitet"> | **arbeitet**: Cody tippt, mit animierten Denkpunkten. |
| <img src="docs/img/cody-waiting.gif" width="72" alt="Cody wartet"> | **eine Erlaubnis braucht oder auf dich wartet**: Cody winkt, zeigt ein „!“ und eine Sprechblase. |
| <img src="docs/img/cody-done.gif" width="72" alt="Cody jubelt"> | **fertig ist**: Cody jubelt, Sprechblase „Projektname: fertig!“. |
| <img src="docs/img/cody-error.gif" width="72" alt="Cody ist betreten"> | **mit einem Fehler abbricht**: Cody schaut betreten. |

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
├─ tools/gen-docs.mjs   Erzeugt die animierten GIFs der README (docs/img)
├─ plugin/              Claude-Code-Plugin mit Hooks
└─ STATUS.md            Aktueller Stand und nächste Schritte
```

## Entwickeln

Voraussetzungen (Windows): Node 20+, Rust (`rustup`), Visual Studio mit Workload „Desktopentwicklung mit C++“ (MSVC + Windows SDK), WebView2.

```powershell
node tools/gen-pets.mjs        # Sprites neu erzeugen
node tools/gen-docs.mjs        # GIFs für die README neu erzeugen (docs/img)
cd app
npm install
npm run tauri dev              # App starten
```

Das Plugin braucht `codypets-hook` im PATH. Zum Entwickeln einmal `cargo build --bin codypets-hook` ausführen und `app\src-tauri\target\debug` in den PATH aufnehmen. Dann `claude --plugin-dir ./plugin`.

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
