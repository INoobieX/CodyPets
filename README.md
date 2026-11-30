<div align="center">

# CodyPets

<img src="docs/img/pets.gif" alt="Cody and his color variants Minty, Pinky, Sunny and Violet" width="612">

**English** · [Deutsch](README.de.md)

**A tiny pixel-art pet on your desktop that tells you when [Claude Code](https://claude.com/claude-code) is done or waiting for you.**

</div>

The pet stays on top of your windows, can be dragged anywhere, and reacts live to what happens in your Claude Code sessions. Do something else while Claude works instead of watching the terminal.

## Setup in 2 steps (Windows)

**1. Download and install the app**
&nbsp;&nbsp;&nbsp;&nbsp;➜ [**Get CodyPets_x64-setup.exe from the latest release**](https://github.com/INoobieX/CodyPets/releases/latest) and run it. No admin rights, no Node, no Rust required.

**2. Install the plugin in Claude Code** (once)

```
/plugin marketplace add INoobieX/CodyPets
/plugin install codypets@codypets-marketplace
```

Then open a new terminal once. From now on the pet appears automatically when you start a Claude Code session and disappears when the last one ends.

> **Note:** The installer is not code-signed yet, so Windows may show "Windows protected your PC": click **More info → Run anyway**.
> Uninstall: Windows Settings → Apps → CodyPets, and `/plugin uninstall codypets` in Claude Code.
>
> Status: early version, Windows only. See [STATUS.md](STATUS.md) (German).

## What it does

| The pet | When Claude Code … |
|:---:|---|
| <img src="docs/img/cody-idle.gif" width="72" alt="Cody resting"> | **is ready**: Cody takes a break. |
| <img src="docs/img/cody-working.gif" width="72" alt="Cody working"> | **is working**: Cody types, with animated thinking dots. |
| <img src="docs/img/cody-waiting.gif" width="72" alt="Cody waiting"> | **needs permission or is waiting for you**: Cody waves, shows a "!" and a speech bubble. |
| <img src="docs/img/cody-done.gif" width="72" alt="Cody cheering"> | **is finished**: Cody cheers, bubble "project: done!". |
| <img src="docs/img/cody-error.gif" width="72" alt="Cody looking sad"> | **stops with an error**: Cody looks dejected. |

- **Multiple sessions:** Each Claude session gets its own state and its own pet (in one row or as separate windows). Hover over a pet to see the session name.
- **Click the pet** to acknowledge "done", "error" and "waiting". Drag to move it, the position is remembered.
- **Tray icon** with menu: settings, show/hide pet, quit.
- **Settings window:** pick a pet, change its size, test the states, check the connection to Claude Code.
- **Pet packs:** pets are plain folders with a sprite sheet and a `pet.json`, so others can contribute their own.

## How it works

```
Claude Code ──hook──▶ codypets-hook ──HTTP POST──▶ CodyPets app (127.0.0.1:47821)
 (Stop, Notification,   (tiny program,               │
  UserPromptSubmit …)    starts the app if needed)   ▼
                                           pet window + tray + settings
```

1. On events (hooks), Claude Code runs the small program `codypets-hook` and passes JSON via stdin (`session_id`, `cwd`, event name …). It is installed with the app and lives on your PATH.
2. The program sends the event with a token to the local app and starts it on `SessionStart` if it is not running. The server listens on loopback only.
3. The app tracks the events per session and animates the pet.

The plugin (folder `plugin/`) only contains the hook configuration. The app and the hook program come with the installer.

## Project structure

```
CodyPets/
├─ app/                 Tauri 2 app (Rust core + web UI with Vite/TypeScript)
│  ├─ src-tauri/        Tray, windows, event server (tiny_http), single instance, hook program (src/bin)
│  ├─ src/              Pet renderer (pet.ts) and settings UI (settings.ts)
│  ├─ index.html        Pet window (transparent, always on top)
│  └─ settings.html     Settings window
├─ pets/                Pet packs (cody/ with pet.json + sheet.png, index.json)
├─ tools/gen-pets.mjs   Generates the pixel-art sprites by script
├─ tools/gen-docs.mjs   Generates the animated GIFs of this README (docs/img)
├─ plugin/              Claude Code plugin with hooks
└─ STATUS.md            Current state and next steps (German)
```

## Development

Requirements (Windows): Node 20+, Rust (`rustup`), Visual Studio with the "Desktop development with C++" workload (MSVC + Windows SDK), WebView2.

```powershell
node tools/gen-pets.mjs        # regenerate sprites
node tools/gen-docs.mjs        # regenerate README GIFs (docs/img)
cd app
npm install
npm run tauri dev              # run the app
```

The plugin needs `codypets-hook` on your PATH. For development, run `cargo build --bin codypets-hook` once and add `app\src-tauri\target\debug` to your PATH. Then run `claude --plugin-dir ./plugin`.

Build the installer: `cd app; npm run tauri build` (output in `app/src-tauri/target/release/bundle/nsis`). A release is created automatically when you push a `v*` tag (GitHub Action `.github/workflows/release.yml`).

Send an event by hand (to test without Claude Code):

The app requires a token. It is stored in the file `token` in `%APPDATA%\CodyPets` (macOS: `~/Library/Application Support/CodyPets`, Linux: `~/.config/CodyPets`):

```powershell
$t = (Get-Content "$env:APPDATA\CodyPets\token").Trim()
curl.exe -X POST http://127.0.0.1:47821/event -H "Content-Type: application/json" -H "X-CodyPets-Token: $t" -d '{\"hook_event_name\":\"Stop\",\"session_id\":\"x\",\"cwd\":\"C:\\demo\\project\"}'
```

## Create your own pet

A pet is a folder `pets/<id>/`:

- `sheet.png`: sprite sheet. Rows are states (`idle`, `working`, `waiting`, `done`, `error`), columns are frames.
- `pet.json`: name, author, frame size and, per state, `row`, `frames` and `fps`.

`node tools/gen-pets.mjs` shows how Cody is generated from pixel matrices. The format will be documented in more detail.

## License

MIT, see [LICENSE](LICENSE).
