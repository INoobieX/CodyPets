# CodyPets

Ein kleines Pixel-Art-Pet, das auf deinem Desktop sitzt und dir Bescheid gibt, wenn **Claude Code** mit einer Aufgabe fertig ist oder auf dich wartet.

Das Pet liegt immer im Vordergrund, lässt sich frei verschieben und reagiert live auf das, was in deinen Claude-Code-Sitzungen passiert. So kannst du in Ruhe etwas anderes tun, statt die Konsole im Auge zu behalten.

> Status: Frühe Entwicklung (MVP in Arbeit). Siehe [STATUS.md](STATUS.md).

## Was es kann

| Claude Code … | Das Pet … |
|---|---|
| bekommt einen Prompt | arbeitet (animiert, Denkpunkte) |
| braucht eine Erlaubnis oder wartet auf dich | winkt und zeigt ein „!“ mit Sprechblase |
| ist fertig | jubelt, Sprechblase „Projektname: fertig!“ |
| bricht mit Fehler ab | schaut betreten (Fehler-Zustand) |

- **Mehrere Sitzungen:** Pro Claude-Session wird ein Zustand geführt. Das Pet zeigt den wichtigsten (wartet > Fehler > arbeitet > fertig) und nennt den Projektordner.
- **Klick aufs Pet** quittiert „fertig“, „Fehler“ und „wartet“. Ziehen verschiebt es, die Position wird gespeichert.
- **Tray-Icon** mit Menü: Einstellungen, Pet ein-/ausblenden, Beenden.
- **Einstellungs-GUI:** Pet aussuchen, Größe ändern, Zustände testen, Verbindungsstatus zu Claude Code ansehen.
- **Pet-Packs:** Pets sind einfache Ordner mit Sprite-Sheet und `pet.json`, damit andere eigene Pets beisteuern können.

## So funktioniert es

```
Claude Code ──Hook──▶ notify.mjs ──HTTP POST──▶ CodyPets-App (127.0.0.1:47821)
 (Stop, Notification,   (winziger Client,          │
  UserPromptSubmit …)    startet App bei Bedarf)   ▼
                                           Pet-Fenster + Tray + Settings
```

1. Claude Code ruft bei Events (Hooks) ein kleines Skript auf und übergibt JSON per stdin (`session_id`, `cwd`, Event-Name …).
2. Das Skript schickt das Event an die lokale App. Der Server lauscht nur auf Loopback.
3. Die App wertet die Events pro Session aus und animiert das Pet.

Die Installation soll später über ein Claude-Code-Plugin laufen:

```
/plugin marketplace add <user>/CodyPets
/plugin install codypets
```

Das Plugin bringt die Hooks mit. Die Desktop-App kommt als Installer über GitHub Releases.

## Projektstruktur

```
CodyPets/
├─ app/                 Tauri-2-App (Rust-Kern + Web-UI mit Vite/TypeScript)
│  ├─ src-tauri/        Tray, Fenster, Event-Server (tiny_http), Single-Instance
│  ├─ src/              Pet-Renderer (pet.ts) und Settings-GUI (settings.ts)
│  ├─ index.html        Pet-Fenster (transparent, always on top)
│  └─ settings.html     Einstellungsfenster
├─ pets/                Pet-Packs (cody/ mit pet.json + sheet.png, index.json)
├─ tools/gen-pets.mjs   Generiert die Pixel-Art-Sprites per Skript
├─ plugin/              Claude-Code-Plugin mit Hooks (geplant)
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

Noch offen.
