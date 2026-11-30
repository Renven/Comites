# Comites

English | [简体中文](README.zh-CN.md)

> **Upstream Source**: Evolved from [jaaasonho/Araneae](https://github.com/jaaasonho/Araneae) (MIT License).
> **Comites** ([Renven/Comites](https://github.com/Renven/Comites), Latin for *"Companions"*) expands the original project with a procedural 3D long-haired tabby & white cat **「十三幺」** (switchable between **Realistic** and **Cute** styles), a **pink cat paw** tray/app icon, full **Windows 10/11 desktop support**, **automatic zero-power suspension on display-off / lock / Modern Standby**, **pointer avoidance**, **launch-at-startup**, **spider color presets**, and **Windows rendering optimizations**.

A procedural 3D desktop companion that walks, observes, sits, dodges, and dashes across your screen—switchable with one click between the fluffy cat **「十三幺」** and the articulated **spider**. Built with **Tauri 2 + Three.js**, every model, coat texture, fur wisp, and gait is generated purely in code with zero external 3D models or runtime network access.

---

## Highlights & Enhancements

While preserving compatibility with macOS and the standalone browser edition, **Comites** adds the following features on `main`:

- **Procedural 3D Cat「十三幺」& Character Switching**:
  - Switch seamlessly between **Spider**, **十三幺 · Realistic** (graceful long-haired proportions), and **十三幺 · Cute** (plush chubby proportions) from the tray / menu bar, Control Panel, or browser UI.
  - Pure-code procedural coat textures & silky fur wisps: inverted-V white face blaze, olive-green eyes with eyeliner & blinking eyelids, pink nose, snowy-white chest mane & paws, dark brown-black tabby saddle, and an articulated plumed bottle-brush tail with a white underside curl.
  - Smooth four-legged walk / trot / sprint animations, expressive head/ear motions, and an automatic cozy sitting pose when resting.
- **Pink Cat Paw Branding & Icons**: Custom glossy sakura-pink cat paw SVG, multi-size `icon.ico` / `icon.icns`, and full-color pink paw tray icons on both Windows and macOS.
- **Full Windows Desktop Support (`x64`)**: Verified on Windows 10 (22H2+) and Windows 11 with transparent click-through overlay (`WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW`), multi-monitor routing, mixed-DPI seam alignment, and system tray integration.
- **Automatic Power / Session Suspension (Windows)**:
  - Monitors display state (`GUID_SESSION_DISPLAY_STATUS`), session lock/unlock (`WTSRegisterSessionNotification` + startup `WTSSessionInfoEx` detection), and sleep / Modern Standby (`RegisterSuspendResumeNotification`) via a hidden top-level Win32 message window.
  - Automatically suspends rendering, timers, and mouse-hook processing across both the floating **pet** window and the **Browser Version (`original`)** window, dropping suspended CPU usage by >99% and GPU utilization to `0%` without altering the user's manual Pause or Hide settings.
  - Uses monotonic power epochs to discard stale cross-suspend frames, async layout/cursor responses, and queued mouse input, resuming smoothly on wake/unlock.
- **Zero-Polling Pointer Avoidance (Windows)**: Optional **Avoid Pointer** mode (outside Follow mode) checks cursor proximity directly in the low-level mouse hook so the companion darts away when your pointer gets close.
- **Windows Launch at Startup**: Toggle in the control panel that persists or removes the current-user login entry under `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` (`Comites`).
- **Custom Colors & 10 Spider Presets**: When using the Spider character, pick any custom `#RRGGBB` tint or switch between 10 famous spider presets (*Black Widow, Redknee, Peacock, Wandering, Funnel-Web, Wolf, Golden Orb, Goliath, Huntsman, Crab*).
- **Windows Rendering & Power Diagnostics**: Adaptive frame pacing (24–60 FPS), tight 512×512 companion-tracking shadow map, and a process-group CPU/GPU measurement script (`scripts/measure-windows-power.ps1`).

---

## Core Features

- **Dual Procedural 3D Companions**: Four-legged feline gait, sitting/blinking/tail-sway animations for **十三幺**, plus articulated eight-legged grounded gait, momentum braking, skid marks, and dust particles for the **spider**.
- **Three Behavior Modes**: Autonomous patrol (*Patrol*), follow the cursor (*Follow Pointer*), or inspect in place (*Observe*).
- **Multi-Display Transparent Overlay**: Click-through by default, supporting horizontal, vertical, and staggered monitor arrangements, plus an option to confine movement to the current display.
- **Appearance & Controls**: Adjustable speed (`0.35×–3.00×`, default `1.25×`), size (`0.35×–2.10×`, default `0.50×`), character switcher, spider color/presets, pause, hide, and automatic Simplified Chinese / English UI following the system language.
- **Offline & Self-Contained**: Three.js r170 is bundled locally; zero telemetry, accounts, or network requests at runtime.

---

## Using the Desktop Companion

On launch, the companion appears on your desktop with a **pink cat paw icon** in the **system tray (Windows)** or **menu bar (macOS)**. Click it to switch characters (**Spider**, **十三幺 · Realistic**, **十三幺 · Cute**), change modes, or open the Control Panel.

| Action | Effect |
| --- | --- |
| Tray / menu bar or Control Panel → Character | Switch between Spider, 十三幺 · Realistic, and 十三幺 · Cute |
| Tray / menu bar or Control Panel → Mode | Switch between Patrol, Follow Pointer, and Observe |
| Windows `Ctrl + click` / macOS `⌘ Command + click` | Dash to the clicked point at up to `3×` speed; click again to redirect |
| Toggle **Avoid Pointer** *(Windows)* | Make the companion dodge when your cursor approaches (outside Follow mode) |
| Toggle **Allow Cross-Display Movement** | Restrict or allow roaming, following, and dashing across monitors |
| Color Picker / Presets *(Spider)* | Apply a custom hex tint or one of 10 spider presets (with one-click reset) |
| **Pause** / **Hide** (or `Space` in Control Panel) | Stop continuous rendering and ignore movement commands |
| Toggle **Launch at Startup** *(Windows)* | Add or remove current-user login autostart in `HKCU\...\Run` |

- Regular clicks and double-clicks pass straight through to underlying apps.
- Manual dashes preserve your active mode; changing modes cancels an active dash.
- Runtime settings (character, mode, speed, size, color, pause, hide) stay in memory and reset on relaunch; only Windows **Launch at Startup** is persisted in the user registry.

### Multi-Display, Power & Known Limitations

- **Displays**: Monitors must share an edge for crossing; mirrored displays are treated as one region. Hot-plugging or rearranging displays updates coordinates automatically and recovers the companion onto a visible screen if its display is disconnected.
- **Power & Lock Screen (Windows)**: Display-off (`Off`), session lock, and sleep / Modern Standby pause rendering automatically (`Dimmed` keeps running). On lock/unlock or wake, manual Pause and Hide states are preserved intact.
- **Overlays & Permissions**: Coverage is not guaranteed over lock screens, UAC prompts, exclusive fullscreen games, or other later topmost windows. Due to Windows UIPI, standard-privilege builds cannot receive `Ctrl + click` over elevated (Administrator) windows.
- **Signing**: Local builds are unsigned (no Authenticode signature or Apple notarization) and include no automatic updater.

### Mouse Events & Privacy

The desktop companion uses passive global mouse monitoring (`WH_MOUSE_LL` on Windows; `NSEvent` global monitor on macOS) strictly for `Ctrl + click` / `Command + click` dash detection and optional local cursor-proximity checks for **Avoid Pointer** on Windows. It never swallows mouse events, never logs keystrokes or cursor trajectories, and contains no telemetry or network upload code.

---

## Running & Building from Source

### Windows Desktop Companion (`x64`)

Requires **Node.js 18+**, **Visual Studio C++ Build Tools** (MSVC + Windows 10/11 SDK), **Rust 1.88+** (`x86_64-pc-windows-msvc`), **WebView2 Runtime** (preinstalled on Windows 11), and **Tauri CLI 2**:

```powershell
cargo install tauri-cli --version '^2' --locked
npm run desktop:dev
```

Build the Release executable or NSIS installer:

```powershell
# Standalone Release executable -> src-tauri/target/release/comites-desktop.exe
cargo build --release --manifest-path src-tauri/Cargo.toml --locked

# NSIS Installer -> src-tauri/target/release/bundle/nsis/
npm run desktop:build:win
```

### macOS Desktop Companion

Requires **Node.js 18+**, **Rust**, **Xcode Command Line Tools**, and **Tauri CLI 2** (verified on Apple Silicon):

```bash
xcode-select --install
cargo install tauri-cli --version '^2' --locked
npm run desktop:dev
npm run desktop:build
```

App bundle output: `src-tauri/target/release/bundle/macos/Comites.app`.

### Standalone Browser Version

Requires **Node.js 18+** (no `npm install` needed):

```bash
# Localhost only
npm run dev

# Allow access from other devices on the same LAN (PowerShell)
$env:HOST='0.0.0.0'; node server.mjs
```

Open **http://127.0.0.1:4173/** (or `?pet=cat-realistic` / `?pet=cat-cute`; do not open `dist/index.html` directly because ES Modules require HTTP). Browser controls: **click to move, double-click to dash, `Space` to pause**.

---

## Project Structure & Verification

| Path | Responsibility |
| --- | --- |
| `dist/app.js` | 3D scene, character switching, simulation loop, and top-level Tauri suspend bridge |
| `dist/cat.js` | Procedural 3D cat「十三幺」(Realistic & Cute styles), UV coat textures, fur wisps, four-legged gait, and 2D fallback |
| `dist/organic.js` | Procedural spider anatomy, color/preset materials, hairs, and 2D fallback |
| `dist/motion.js`, `dist/gait.js`, `dist/leg-safety.js` | Kinematics, eight-legged gait, support constraints, and leg clearance |
| `dist/patrol.js`, `dist/skid-effects.js` | Autonomous patrol, observation gestures, and braking effects |
| `dist/desktop*.js` | Multi-display routing, viewport cropping, native frame clock, i18n, and suspend state sync |
| `dist/controls.html`, `dist/controls.js` | Desktop control panel UI |
| `src-tauri/src/main.rs` | Tauri app lifecycle, `FrameClock`, pink-paw tray menu, and IPC commands |
| `src-tauri/src/power.rs` | Windows display / lock / Modern Standby monitor and `SuspendState` state machine |
| `src-tauri/src/interaction.rs` | Global passive mouse hook, click gesture, pointer avoidance, and epoch filtering |
| `src-tauri/src/desktop.rs`, `autostart.rs`, `settings.rs`, `language.rs` | Native display geometry, Windows autostart, validated settings, and locale detection |
| `scripts/` | Simulation checks, desktop & cat unit tests, and `measure-windows-power.ps1` |

### Checks & Tests

```powershell
# JavaScript syntax check
npm run check

# Rust formatting, compile check & unit tests (30 tests)
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo check --manifest-path src-tauri/Cargo.toml --locked
cargo test --manifest-path src-tauri/Cargo.toml --locked

# Desktop & cat Node unit tests (34 tests: cat, routing, clock, suspend, viewport, i18n, colors)
node --test scripts/check-cat.mjs scripts/check-desktop-routing.mjs scripts/check-desktop-clock.mjs scripts/check-desktop-suspend.mjs scripts/check-desktop-viewport.mjs scripts/check-desktop-i18n.mjs scripts/check-desktop-color.mjs

# Windows process-group CPU & GPU power sampling (replace <PID> with running comites-desktop PID)
powershell -ExecutionPolicy Bypass -File scripts/measure-windows-power.ps1 -ProcessId <PID> -Seconds 30
```

> **Windows CI**: `.github/workflows/windows.yml` runs JS syntax checks, `cargo fmt --check`, all 7 desktop/cat Node test suites, `cargo check --locked`, and `cargo test --locked` on `windows-latest`. Note that `scripts/check-desktop-motion.mjs` is retained in `npm run desktop:test` but currently fails on the unchanged upstream baseline at `manual-horizontal-slow: patrol took over a manual destination`.

---

## License & Third-Party Notices

- **Upstream & License**: Released under the [MIT License](LICENSE), originally created by [jaaasonho](https://github.com/jaaasonho) ([jaaasonho/Araneae](https://github.com/jaaasonho/Araneae)).
- **Three.js r170**: Bundled under `dist/assets/`, copyright Three.js authors, MIT License (see [THREE-LICENSE.txt](dist/assets/THREE-LICENSE.txt)).
- **Rust Dependencies**: Pinned in `src-tauri/Cargo.lock` and remain under their respective licenses.
