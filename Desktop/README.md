# RPG Table — Desktop Client

An Electron shell around the existing RPG Table web app. It is a **thin client**:
it renders the pages your server already serves and adds what a browser tab
cannot — real windows on real monitors, an application menu, system-wide
hotkeys, a tray icon and native save dialogs.

No server code and no web-app code lives here. Nothing under `Application/` was
changed to make this work, and nothing here needs to change when the web app
does.

---

## Running it

```bash
cd Desktop
npm install
npm start
```

If `npm install` finishes without downloading the Electron binary (no
`node_modules/electron/dist/`), run the download step directly:

```bash
node node_modules/electron/install.js
```

> **Running from inside a VS Code terminal or an agent session:** these set
> `ELECTRON_RUN_AS_NODE=1`, which makes any Electron binary boot as plain Node
> and crash with `Cannot read properties of undefined (reading 'setAppUserModelId')`.
> Launch with the variable cleared: `env -u ELECTRON_RUN_AS_NODE npm start`.
> A normal terminal or a built installer is unaffected.

`npm run dev` does the same and opens DevTools.

## Building the Windows installer

```bash
npm run build      # NSIS installer + portable .exe, into Desktop/dist/
npm run pack       # unpacked folder only, for a quick check
```

Both artifacts are x64. The app is unsigned, so SmartScreen will warn on first
run of the installer.

## Building for Linux

```bash
npm run build:linux   # AppImage, into Desktop/dist/
npm run pack:linux    # unpacked folder only, for a quick check
```

Build it on Linux. The result is one x64 file,
`dist/RPG-Table-<version>-linux-x86_64.AppImage`, which needs FUSE 2 to run
(`fuse2` on Arch). Some file managers have no app set for AppImage files; start
it from a terminal or a launcher entry instead.

The Linux build uses `normal` compression on purpose. With the `maximum` the
Windows build uses, the AppImage took over a minute to show a window; with
`normal` it takes about 1.5 seconds and is 24 MB larger.

`desktopName` in `package.json` is the window's app id on Linux. A hand-made
launcher entry should be called `rpg-table-desktop.desktop` and have
`StartupWMClass=rpg-table-desktop`, so the window gets the right icon.

---

## First run

The app asks for a server address. Enter a bare host (`dnd.example.com`,
`192.168.1.20:3000`) or a full URL; a bare host is tried over HTTPS first, then
HTTP. The address is only accepted if `GET /api/config` answers with the RPG
Table payload, so a typo cannot be saved.

Two things the setup screen handles for you:

- **Self-hosted certificates.** If the certificate does not validate — the usual
  case when reaching a server by IP, since a public CA cannot issue for a bare IP
  — you are shown the issuer, subject and SHA-256 fingerprint and asked once.
  The approved fingerprint is pinned; if it ever changes, you are asked again.
  Nothing is trusted silently.
- **Host mismatch.** The server publishes the host it sends live updates from
  (`WS_URL`). If you connect by IP while the server publishes a domain, realtime
  traffic would arrive from a different origin than the pages. The setup screen
  says so and offers to switch to the published address.

Change the server later from **File → Change Server…**.

---

## What the desktop adds

**Multi-monitor windows** — `File → New Window` opens any screen of the app as
its own native window: Table, DM Panel, Character Sheet, Monsters, Events,
Treasury, Stories, Music, Now Playing, Music Library, Campaigns, Console, Second
Screen. Each remembers
its own size, position, monitor, maximised/fullscreen state and zoom level.
`Window → Move to Display` throws the focused window at another monitor, and the
Table and Second Screen open on a secondary monitor by default when one exists.

**Menus and shortcuts** — Back/Forward/Home, Reload, Reload-and-clear-cache,
zoom in/out/reset (remembered per screen), real fullscreen, Always on Top,
DevTools.

**Global hotkeys** — reach a window while another application has focus.
Defaults: `Ctrl+Alt+T` table, `Ctrl+Alt+D` DM panel, `Ctrl+Alt+C` character
sheet, `Ctrl+Alt+M` music, `Ctrl+Alt+R` bring everything forward. Pressing one
again minimises that window. Rebind them in Settings by clicking a box and
pressing the keys; a shortcut another application already owns is reported
instead of failing silently.

The music key is resolved on each press from whoever is signed in. Both roles
open the same page — `/music.html` decides what to show from the session — so
this only picks the window shape:

| Signed in as | Opens | What it shows |
|---|---|---|
| DM | **Music** (420×620) | Playlist picker, transport, seek, loop mode and the track list — the same controls as the table screen's music modal, which loads this very page in an iframe. |
| Player, or signed out | **Now Playing** (460×170) | Track name, position and local volume, read-only. No auth guard, so it works signed out. |

The page seeds itself from `GET /api/sound/state` and then follows the DM over
realtime, so it is correct the moment it opens whether or not anything spawned
it. (The old `/music-player.html` needed an opener window to hand it state and
closed itself whenever a table window loaded, which made it useless here; that
URL now redirects to `/music.html`.)

**Music Library** (`/playlists.html`) is a separate window for uploading sounds
and editing playlists. It is not what the music hotkey opens, and it is DM-gated
server-side.

When several windows of the app are open on one machine — say the table on the
projector and the Music window on the laptop — they elect exactly one to play
the audio, so a track never plays twice a fraction of a second apart. A
dedicated music window outranks a table window; close it and the table picks the
sound back up where it was.

**Tray icon** — quick access to the main screens. With *keep running when the
last window closes* enabled, the app stays in the tray so the hotkeys keep
working.

**Native save dialogs** — database backups, map exports and character XML open a
real Save dialog, remember the last folder, and give a "show in folder"
notification when finished, instead of dropping silently into Downloads.

**Offline screen** — when the server cannot be reached you get a page naming the
address and the failure, with a manual retry and an automatic one every 20
seconds, so a server restart recovers on its own.

---

## How it works

```
src/main/         main process
  main.js           lifecycle, single-instance lock, permission policy
  config.js         JSON settings in the Electron userData folder
  windows.js        window roles, geometry, navigation policy
  certs.js          per-host certificate trust, pinned by fingerprint
  downloads.js      native save dialogs
  menu.js           application menu (rebuilt when monitors change)
  tray.js           tray icon
  shortcuts.js      global hotkeys
  session-store.js  the shared login state
  ipc.js            every channel the renderer can reach
src/preload/
  app-preload.js    loaded into web-app windows — the session mirror
  ui-preload.js     loaded into setup/settings — the configuration API
src/renderer/     the app's own pages (setup, settings, offline)
```

### The one non-obvious part: the session mirror

The web app keeps its login in `sessionStorage` (`rpgSession`, plus the legacy
`tableMasterPw` / `dmMasterPw` keys). Every browser window gets a private copy of
`sessionStorage`, so opening the table in a second window would land on the login
screen even though you just signed in.

`session-store.js` holds one authoritative copy in the main process and
`app-preload.js` mirrors it into every window:

- **Seeding** happens synchronously in the preload, before any page script is
  parsed, because `login.js` checks `sessionStorage` in a top-level script. A
  window that already has its own session keeps it — that is the window you just
  signed in on.
- **Outward sync** is a 700ms poll. `sessionStorage` cannot be observed from a
  preload's isolated world (the page mutates a different JS wrapper over the same
  storage) and the `storage` event never fires for the window that made the
  change, so polling three short strings is the reliable option.
- **Inward sync** is a broadcast: signing out in one window signs out the rest.

Kept in memory only, never written to disk — quitting the app signs you out,
exactly as closing the browser does today.

### Security posture

Web-app windows run with `contextIsolation: true`, `nodeIntegration: false` and
`sandbox: true`. The only thing exposed to them is `window.rpgDesktop`, carrying
an `isDesktop` flag and the two actions the offline page needs — no filesystem,
no settings, no session access. Configuration is reachable only from the app's
own local pages, which use a separate preload. Camera and microphone permission
requests are refused; only fullscreen and notifications are granted. Links that
leave your server open in the system browser rather than hijacking a game window.

### Settings

Stored as one JSON file in the Electron userData folder (`Settings → Open
Settings Folder`, or `%APPDATA%/RPG Table/config.json`). Server URL, trusted
certificate fingerprints, per-role window geometry and zoom, hotkeys, and tray
preferences. Maintenance buttons reset window positions, forget trusted
certificates, or clear cookies and cached pages.

### Install report

At launch, at most once a day, the client sends an anonymous install report to
`https://dnd.kimse.me` (`src/main/telemetry.js`, since 1.0.4): a random install id
kept in `config.json`, the app version, operating system + architecture, and the
host name of the configured server. Nothing else. Untick **Send an anonymous install
report** in Settings to stop it. See "Install reporting" in the main README.
