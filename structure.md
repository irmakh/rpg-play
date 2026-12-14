# Project Structure

Complete file tree of the RPG Play repository — **git-tracked files only**. Untracked/ignored content (`node_modules/`, `.git/`, runtime uploads under `public/uploads/` and `public/story-images/`, local `.db` files, `.env`, daily memory logs, sample XML imports) is excluded.

← Back to [README.md](README.md)

*Last updated: 2026-11-01 (frontend v319).*

---

## Full Tree

```
char_sheet/
├── Application/                        # The web app (Node.js + Express + vanilla JS frontend)
│   ├── db/                             # Database layers (one set of files PER CAMPAIGN)
│   │   ├── campaign-store.js           #   Opens/caches each campaign’s DBs; provisions + migrates
│   │   ├── campaignsdb.js              #   Campaign registry (names, covers, hashed DM passwords, sessions)
│   │   ├── localdb.js                  #   openCampaignDb() — characters, media, tokens, …
│   │   ├── mediadb.js                  #   openMediaDb() — chat images + table map blob
│   │   └── storiesdb.js                #   openStoriesDb() — stories and sequences
│   ├── lib/                            # Cross-cutting server helpers
│   │   ├── auth.js                     #   Token checks: masterAuth, charAuth, sessionAuth (any login to this campaign)
│   │   ├── caller.js                   #   provenCharId(): the character a request proves to be
│   │   ├── captcha.js                  #   In-house maths captcha, rendered to PNG by sharp
│   │   ├── cond-timers.js              #   Condition durations, asked about at the start of a turn (pure)
│   │   ├── login-guard.js              #   Failed-login lockout per address + account
│   │   ├── passwords.js                #   Async scrypt hash/verify (salt:hash)
│   │   ├── realtime-audience.js        #   Who each live connection is, and which events it may receive
│   │   ├── request-context.js          #   AsyncLocalStorage campaign scope + db proxies
│   │   ├── security-middleware.js      #   Security headers, session gate, body limits by caller
│   │   ├── sessions.js                 #   Opaque session tokens (stored as SHA-256) + setup tickets
│   │   ├── telemetry.js                #   Install report to the licensor at startup and daily (README "Install reporting")
│   │   ├── undo.js                     #   Undo registry: 15-second reverses, owner or DM, per campaign
│   │   ├── upload-paths.js             #   The one rule for resolving upload paths safely
│   │   └── weather-words.js            #   A day's weather log (numbers and levels) in words
│   ├── public/                         # Served frontend (HTML / CSS / JS + PWA)
│   │   ├── console/                    #   Two-screen console for a handheld (map + info panel)
│   │   │   ├── index.html              #     Launcher and login (with campaign choice)
│   │   │   ├── manifest-d20-companion.json  # PWA manifest — companion info screen
│   │   │   ├── manifest-d20.json       #     PWA manifest — tactical map screen
│   │   │   ├── manifest.json           #     PWA manifest — launcher
│   │   │   ├── probe.html              #     Device check: screen size and gamepad as the browser reports them
│   │   │   ├── table-console.html      #     Map screen (top screen): shared table map in the console frame
│   │   │   └── table-secondary.html    #     Info panel (bottom screen): Turn, Token, Chat, Handouts, Table, More
│   │   ├── css/                        #   Stylesheets
│   │   │   ├── console/                #     Console styles (own design system; templates.css sets its --c-* tokens)
│   │   │   │   ├── console.css         #       Console design system (tokens, shared pieces, login in the login.html design)
│   │   │   │   ├── map.css             #       Frame around the map (top screen)
│   │   │   │   └── panel.css           #       Info panel (bottom screen)
│   │   │   ├── app-shell.css           #     Full-height DM tool layout
│   │   │   ├── base.css                #     Lamplit design primitives (scoped to html.lamplit)
│   │   │   ├── calendar.css            #     Calendar of Harptos styles
│   │   │   ├── campaigns.css           #     Campaign picker styles (master-detail)
│   │   │   ├── dm.css                  #     DM dashboard styles
│   │   │   ├── fonts.css               #     Self-hosted webfonts (work offline)
│   │   │   ├── handouts.css            #     Handout manager styles (master-detail)
│   │   │   ├── index.css               #     Character sheet styles
│   │   │   ├── loot.css                #     Retired loot manager styles (page redirects to Treasury)
│   │   │   ├── merchant.css            #     Retired merchant shop styles (page redirects to Treasury)
│   │   │   ├── monsters.css            #     Monster library styles
│   │   │   ├── notifications.css       #     Notification bell, panel and toasts
│   │   │   ├── range.css               #     One slider look (map zoom, music, prepare-map grid), finger-sized thumb
│   │   │   ├── stories.css             #     Stories (dashboard/builder/viewer) styles
│   │   │   ├── table-phone.css         #     Table on a phone: bottom tab bar, sheets, peek card, tools button (phone width only)
│   │   │   ├── table-sheet-popout.css  #     Scoped layout for the popped-out character sheet
│   │   │   ├── table-theme-modern.css  #     Modern HUD table theme
│   │   │   ├── table-ux.css            #     Table ease-of-use layer: View menu, dice settings, hint, token menu, hover card
│   │   │   ├── table.css               #     Virtual table styles
│   │   │   ├── templates.css           #     The 20 display templates (generated by scripts/build_templates.py), their console colours, and the template pop-up
│   │   │   ├── tokens.css              #     Design tokens — loaded first on every page; the default navy-and-gold look
│   │   │   ├── treasury.css            #     Treasury manager styles (master-detail)
│   │   │   ├── waiting-screens.css     #     Waiting-screen manager styles
│   │   │   └── weather.css             #     Weather sprite icons, tooltip, table widget
│   │   ├── fonts/                      #   Self-hosted webfonts (Atkinson Hyperlegible, Fraunces; IBM Plex Sans Condensed for the console)
│   │   ├── img/                        #   Static images & PWA icons
│   │   │   ├── parchment/              #     Images of the retired Parchment theme - no page uses them any more
│   │   │   │   ├── bg.jpeg             #       Old background
│   │   │   │   └── header.jpeg         #       Old header
│   │   │   ├── icon-192.png            #     PWA icon (192px)
│   │   │   ├── icon-512.png            #     PWA icon (512px)
│   │   │   ├── weather.jpeg            #     Weather icon sprite (source)
│   │   │   └── weather.png             #     Weather icon sprite
│   │   ├── js/                         #   Frontend scripts
│   │   │   ├── console/                #     Console scripts
│   │   │   │   ├── console-gamepad.js  #       Gamepad: reads the pad, names actions, forwards them between screens
│   │   │   │   ├── console-login.js    #       Shared login form for every console screen, campaign choice
│   │   │   │   ├── panel-core.js       #       Info panel: state, session, helpers, confirm and toast
│   │   │   │   ├── panel-nav.js        #       Info panel: tabs, unread marks, command bar
│   │   │   │   ├── panel-turn.js       #       Info panel: Turn tab and turn control
│   │   │   │   ├── panel-token.js      #       Info panel: Token tab — health, conditions, monster rolls, stat block, manage
│   │   │   │   ├── panel-sheet.js      #       Info panel: a character's Skills / Combat / Spells / Items
│   │   │   │   ├── panel-chat.js       #       Info panel: Chat tab
│   │   │   │   ├── panel-table.js      #       Info panel: Table tab (DM)
│   │   │   │   ├── panel-handouts.js   #       Info panel: Handouts tab
│   │   │   │   ├── panel-music.js      #       Info panel: glue for the shared music code
│   │   │   │   ├── panel-notify.js     #       Info panel: notifications open a tab, not a page
│   │   │   │   ├── panel-pad.js        #       Info panel: what the gamepad does here
│   │   │   │   ├── panel-realtime.js   #       Info panel: live events, link to the map screen, start-up
│   │   │   │   └── table-console.js    #       Map screen: console frame, link to the info panel, gamepad half
│   │   │   ├── index/                  #     Character sheet — 16 modules
│   │   │   │   ├── index-actions.js    #       Actions tab (weapons + action spells + custom actions)
│   │   │   │   ├── index-calc.js       #       AC / init / speed / derived stat calc
│   │   │   │   ├── index-calendar.js   #       Player calendar tab
│   │   │   │   ├── index-char.js       #       Character data load/save + XML import/export
│   │   │   │   ├── index-companions.js #       Companions tab: familiars, summons and beasts the player builds
│   │   │   │   ├── index-dice.js       #       Dice rolling + roll history + toast
│   │   │   │   ├── index-dice3d.js     #       3D dice animation + chat posting
│   │   │   │   ├── index-handouts.js   #       Handouts tab — blind Examine, unread badge
│   │   │   │   ├── index-initiative.js #       Player initiative tracker panel
│   │   │   │   ├── index-items.js      #       Inventory / equipment
│   │   │   │   ├── index-main.js       #       Bootstrap + event wiring
│   │   │   │   ├── index-media.js      #       Portrait + media attachments
│   │   │   │   ├── index-play.js       #       Phone view: Play page + bottom tab bar
│   │   │   │   ├── index-realtime.js   #       Live sync
│   │   │   │   ├── index-state.js      #       Shared mutable state, session, sheetAuthHeaders()
│   │   │   │   ├── index-treasury.js   #       Treasury tab — Free Loot / Shop segments, carts, claimed loots
│   │   │   │   └── index-utils.js      #       Ability/modifier helpers
│   │   │   ├── lib/                    #     Shared frontend utilities — 19 files
│   │   │   │   ├── auth-ui.js          #       Login helpers + captcha widget for every password form; super-admin session lookup
│   │   │   │   ├── calendar-list.js    #       Calendar list view shared by the DM and player calendars
│   │   │   │   ├── chat-pm.js          #       Private messages: recipient picker, own credential headers
│   │   │   │   ├── chat-render.js      #       Render chat messages; sanitises HTML message bodies
│   │   │   │   ├── combat-rules.js     #       HP entry (-7 / +5 / 20) and concentration DC (pure)
│   │   │   │   ├── desktop-link.js     #       Offers the Windows desktop client to browser users
│   │   │   │   ├── dice-engine.js      #       3D dice engine (d20 icosahedron, d10 trapezohedron)
│   │   │   │   ├── dm-nav.js           #       DM bar under the header of every DM page
│   │   │   │   ├── dnd-data.js         #       5e SRD constants (skills, abilities)
│   │   │   │   ├── esc.js              #       esc() / escJs() — escaping for markup and inline handlers
│   │   │   │   ├── fr_calendar.js      #       Calendar of Harptos logic
│   │   │   │   ├── header-fit.js       #       One-row page headers; what does not fit goes into a ☰ menu
│   │   │   │   ├── icons.js            #       Stroke icon sprite (replaces emoji as UI icons)
│   │   │   │   ├── lightbox.js         #       Fullscreen image/video viewer
│   │   │   │   ├── modal-guard.js      #       Backdrop/Escape guard so a filled-in modal is never lost
│   │   │   │   ├── music-sync.js       #       Music audio ownership across windows on one machine
│   │   │   │   ├── page-music.js       #       The DM's music on every logged-in page, with a now-playing chip by the bell
│   │   │   │   ├── notifications.js    #       Notification bell, feed and toasts; Undo notices (notifUndoToast)
│   │   │   │   ├── palette.js          #       Ctrl+K search for DM and players; ?q= fills a page's search
│   │   │   │   ├── prefs.js            #       Preferences panel (per device): dice, motion, notifications
│   │   │   │   ├── realtime.js         #       WS/SSE transport (session token), force-reload, campaign guard, connection light
│   │   │   │   ├── stories-auth.js     #       Stories login gate + authenticated fetch
│   │   │   │   ├── template.js         #       Display template + UI size: applies the choice before first paint, the palette button and pop-up
│   │   │   │   └── weather-ui.js       #       Shared weather icons, tooltip, day markers
│   │   │   ├── table/                  #     Virtual table — 19 modules
│   │   │   │   ├── table-addtoken.js   #       Add-token modal
│   │   │   │   ├── table-auth.js       #       Session load, authHeaders(), logout
│   │   │   │   ├── table-chat.js       #       Table chat, dice broadcast, info cards
│   │   │   │   ├── table-combat.js     #       Condition-duration and concentration prompts, panel rows
│   │   │   │   ├── table-companions.js #       Companion tokens: summon, attacks, own initiative row, dismiss
│   │   │   │   ├── table-handouts.js   #       Handout pop-up, right-panel tab, multi-character hand-out modal
│   │   │   │   ├── table-hppanel.js    #       HP panel + group ability/save rolls
│   │   │   │   ├── table-initiative.js #       Initiative tracker UI
│   │   │   │   ├── table-main.js       #       Bootstrap + DM tools modal
│   │   │   │   ├── table-map.js        #       Canvas, tokens, drawing, fog, ruler, ping, click/shift/box selection
│   │   │   │   ├── table-monsters.js   #       Monster tokens + stat block
│   │   │   │   ├── table-music.js      #       Synced music playback
│   │   │   │   ├── table-panel.js      #       Right-side token quick-roll panel, attack → damage prompt, crit damage
│   │   │   │   ├── table-phone.js      #       Phone layout: tab bar, which sheet shows, peek card, tools button, More
│   │   │   │   ├── table-popout.js     #       Pop panels into separate windows
│   │   │   │   ├── table-realtime.js   #       Live event handling
│   │   │   │   ├── table-state.js      #       Shared state + session
│   │   │   │   ├── table-utils.js      #       Helpers (canvas pos, display names, HP colours)
│   │   │   │   ├── table-ux.js         #       Ease-of-use layer (table.html only): wheel zoom, pan, touch, shortcuts, token menu, hover card
│   │   │   │   ├── table-waiting.js    #       Waiting-screen overlay, picker + pop-out lock
│   │   │   │   └── table-weather.js    #       Toolbar weather widget for the current date
│   │   │   ├── campaigns.js            #     Campaign picker — list, detail, login, create/settings/delete
│   │   │   ├── dm.js                   #     DM dashboard
│   │   │   ├── events.js               #     DM calendar + weather roller
│   │   │   ├── handouts.js             #     Handout manager (DM) — authoring, hand-out, outcome tagging
│   │   │   ├── login.js                #     Login screen logic (campaign-scoped)
│   │   │   ├── loot.js                 #     Retired loot manager (page redirects to Treasury)
│   │   │   ├── maintenance.js          #     Maintenance page — clients, sessions, lockouts, login activity
│   │   │   ├── merchant.js             #     Retired merchant manager (page redirects to Treasury)
│   │   │   ├── monster-stat-block.js   #     Shared monster stat-block renderer
│   │   │   ├── monsters.js             #     Monster library (DM)
│   │   │   ├── prepare-map.js          #     Map prep tool (DM) — fetches map images with the DM login
│   │   │   ├── treasury.js             #     Treasury manager (DM) — master-detail, images, ledger
│   │   │   └── waiting-screens.js      #     Waiting-screen manager (DM) — images, captions, show/close
│   │   ├── campaigns.html              #   Campaign picker — served at / (the front door)
│   │   ├── dm.html                     #   DM dashboard page
│   │   ├── events.html                 #   DM calendar page
│   │   ├── handouts.html               #   Handout manager page (DM)
│   │   ├── index.html                  #   Character sheet page
│   │   ├── login.html                  #   Login page (all users)
│   │   ├── loot.html                   #   Retired — server 301-redirects /loot.html to /treasury.html
│   │   ├── maintenance.html            #   Unlisted super-admin diagnostics
│   │   ├── manifest.json               #   Main app PWA manifest
│   │   ├── merchant.html               #   Retired — server 301-redirects /merchant.html to /treasury.html
│   │   ├── monsters.html               #   Monster library page
│   │   ├── music.html                  #   Music player — DM controls or player readout;
│   │   │                               #   standalone window, table modal iframe, desktop app
│   │   ├── music-player.html           #   Redirect stub -> music.html (old pop-out URL)
│   │   ├── playlists.html              #   Music library: sound uploads & playlist editing (DM)
│   │   ├── prepare-map.html            #   Map prep page
│   │   ├── stories.html                #   Story dashboard page
│   │   ├── story-builder.html          #   Story editor page (panels, cast, images and videos)
│   │   ├── story-viewer.html           #   Story viewer page (grid / strip)
│   │   ├── sw.js                       #   Service worker (PWA cache; version-synced with FRONTEND_VERSION)
│   │   ├── table.html                  #   Virtual table page
│   │   ├── treasury.html               #   Treasury manager page (loot + shop, DM)
│   │   └── waiting-screens.html        #   Waiting-screen manager page (DM)
│   ├── scripts/
│   │   └── seed_demo_data.py           #   Installs the demo campaign from demo_campaign.zip (zip is not in git)
│   ├── server/                         # Backend
│   │   ├── notify.js                   #   Notification emitter — ctx.notify(), fan-out + coalescing
│   │   └── routes/                     #   18 Express route modules (each exports register(app, ctx))
│   │       ├── auth.js                 #     Login, logout, captcha, passwords, stories gate
│   │       ├── backup.js               #     Per-section JSON export / restore, raw database backup
│   │       ├── campaigns.js            #     Campaign registry API — list/detail/enter/create/settings/delete
│   │       ├── characters.js           #     Character CRUD, quick-roll, roll history, spell slots
│   │       ├── chat.js                 #     Chat, private messages, image sharing, dice broadcast, drawings
│   │       ├── combat.js               #     Condition durations, concentration, turn-change hook
│   │       ├── events.js               #     Calendar dates, events, journals & media, weather
│   │       ├── handouts.js             #     Handouts: two bodies, blind server-side check, DM confirm
│   │       ├── initiative.js           #     Initiative CRUD + turn control
│   │       ├── loot.js                 #     Legacy loot API — kept for cached clients
│   │       ├── maintenance.js          #     Connected clients, sessions, lockouts, login activity
│   │       ├── monsters.js             #     Monster library + XML/JSON import
│   │       ├── notifications.js        #     Notification feed: list, mark seen, clear
│   │       ├── shop.js                 #     Legacy shop API — kept for cached clients
│   │       ├── sound.js                #     Playlists & synced playback
│   │       ├── stories.js              #     Stories & panels (images, MP4/WebM videos)
│   │       ├── table.js                #     Tokens, map, fog, ping, prepared maps, waiting screens
│   │       ├── telemetry.js            #     Install-report collector (licensor's server only)
│   │       ├── treasury.js             #     Unified catalogue: modes, claim, purchase, images, ledger
│   │       └── undo.js                 #     POST /api/undo/:id
│   ├── tests/                          # Vitest suites — 64 files, 1705 tests
│   │   ├── api/                        #   API / integration tests (23)
│   │   │   ├── auth.api.test.js        #     Login, captcha, lockout, sessions
│   │   │   ├── backup-restore.api.test.js  # Backup restore, upload-path safety
│   │   │   ├── calendar.api.test.js    #     Calendar events & journal visibility
│   │   │   ├── campaigns.api.test.js   #     Campaign registry, per-campaign DM passwords, isolation
│   │   │   ├── characters.api.test.js  #     Characters, quick-roll, roll history, spell slots
│   │   │   ├── chat.api.test.js        #     Chat per campaign, private messages, login for table writes
│   │   │   ├── companions.api.test.js  #     Companions: who may summon, move and dismiss
│   │   │   ├── handouts.api.test.js    #     Handout redaction boundary, blind roll, DC guidance
│   │   │   ├── import-roundtrip.api.test.js  # Export → import round-trips
│   │   │   ├── initiative.api.test.js  #     Initiative CRUD + turn control
│   │   │   ├── live-images.api.test.js #     Live image sharing
│   │   │   ├── maintenance.api.test.js #     Maintenance page API
│   │   │   ├── notifications.api.test.js  #  Notification addressing and folding
│   │   │   ├── sound.api.test.js       #     Playlists & playback
│   │   │   ├── stories-context.api.test.js  # Story uploads inside the campaign context
│   │   │   ├── stories.api.test.js     #     Stories, panels, videos
│   │   │   ├── table.api.test.js       #     Tokens, map, ping, prepared maps
│   │   │   ├── telemetry.api.test.js   #     Install-report collector
│   │   │   ├── treasury-piles.api.test.js#     Treasury piles
│   │   │   ├── treasury-requests.api.test.js  # Loot requests queue
│   │   │   ├── treasury.api.test.js    #     Treasury: modes, claim/purchase, redaction, images
│   │   │   ├── waiting-screens.api.test.js  # Waiting screens + parked table
│   │   │   └── weather.api.test.js     #     Weather config, roll and log
│   │   ├── helpers/                    #   Shared test scaffolding
│   │   │   ├── make-ldb.js             #     In-memory localdb factory
│   │   │   ├── setup.test.js           #     Global test setup
│   │   │   └── test-app.js             #     Express app builder for tests
│   │   └── unit/                       #   Unit tests (40)
│   │       ├── auth-events.test.js     #     Login audit events
│   │       ├── auth.test.js            #     lib/auth.js token checks
│   │       ├── backup-tar.test.js      #     Raw backup tar stream
│   │       ├── calendar-list.test.js   #     Calendar list view
│   │       ├── captcha.test.js         #     Captcha issue/verify
│   │       ├── chat-html.test.js       #     Chat HTML sanitiser
│   │       ├── crit-and-bulk.test.js   #     Critical damage, multi-select keeps its first token, hidden-token rolls are DM-only
│   │       ├── dice-fairness.test.js   #     Seeded chi-square dice fairness
│   │       ├── index-actions.test.js   #     Actions tab
│   │       ├── index-calc.test.js      #     Derived-stat calc
│   │       ├── index-char-data.test.js #     Character data model
│   │       ├── index-char-xml.test.js  #     XML export, creator import, spell slots 1–9
│   │       ├── index-damage.test.js    #     Typed damage rolls
│   │       ├── index-dice-history.test.js  # Roll history
│   │       ├── index-dice.test.js      #     Dice rolling
│   │       ├── index-initiative.test.js#     Initiative panel
│   │       ├── index-items.test.js     #     Inventory/equipment
│   │       ├── index-treasury.test.js  #     Treasury tab: carts, rendering, unidentified marker
│   │       ├── index-utils.test.js     #     Ability/modifier helpers
│   │       ├── lib-esc.test.js         #     HTML-escape helper
│   │       ├── lib-upload-paths.test.js#     Upload path resolution
│   │       ├── localdb-import.test.js  #     localdb import
│   │       ├── mediadb.test.js         #     Chat media cap leaves map pictures alone
│   │       ├── login-guard.test.js     #     Failed-login lockout
│   │       ├── music-sync.test.js      #     Music audio ownership
│   │       ├── page-music.test.js      #     Music on every page: which pages play, ownership, tap to resume
│   │       ├── realtime-audience.test.js  #  Per-connection event delivery
│   │       ├── realtime.test.js        #     Frontend live transport
│   │       ├── security-middleware.test.js  # Headers, session gate, body limits
│   │       ├── sessions.test.js        #     Session tokens
│   │       ├── table-map.test.js       #     Table map/canvas
│   │       ├── table-monster-damage.test.js  # Monster damage extraction
│   │       ├── table-spells.test.js    #     Table spell list
│   │       ├── table-utils.test.js     #     Table helpers
│   │       ├── table-phone.test.js     #     Table phone layout: CSS cannot reach a computer; tab and sheet logic
│   │       ├── table-ux.test.js        #     Table ease-of-use helpers: zoom steps, quick HP, tool keys, hover/menu markup
│   │       ├── upload-paths.test.js    #     Upload paths (server wiring)
│   │       ├── treasury-ui.test.js     #     Treasury manager UI
│   │       ├── weather-words.test.js   #     Weather in words
│   │       ├── console-gamepad.test.js #     Console gamepad: reading, repeat, routing, focus movement
│   │       ├── console-panel.test.js   #     Console info panel: who may see what in the initiative order
│   │       ├── sw-precache.test.js     #     Service worker list matches files on disk; version numbers agree
│   │       └── xss-render.test.js      #     User text stays text in the page renderers
│   ├── .env.example                    # Environment template (app)
│   ├── .gitignore                      # Git ignore rules (app)
│   ├── gaston.xml                      # Sample character export (committed reference)
│   ├── package.json                    # Dependencies & npm scripts
│   ├── server.js                       # Express entry point — loads route modules + shared context
│   └── vitest.config.js                # Vitest configuration
├── Android/                            # Android app (com.rpgplay.console), app 1.4: two-screen console, or the whole app on one screen
│   ├── app/build.gradle.kts            #   versionCode / versionName (raise both to publish an update), signing, androidx.webkit
│   ├── app/src/main/AndroidManifest.xml  # Activities, install permission, update-status receiver
│   ├── app/src/main/res/               #   Launcher icon (mipmap-xxxhdpi), strings.xml, themes.xml
│   ├── app/src/main/java/com/rpgplay/console/
│   │   ├── LaunchActivity.kt           #     The icon: both console screens, or the whole app on one screen
│   │   ├── MapActivity.kt              #     MapActivity (top), PanelActivity (bottom), AppActivity (one screen), MaintenanceActivity
│   │   ├── ScreenActivity.kt           #     The WebView screen: Back menu, file picker, controller hand-off, remembered-login script, RpgNative bridge
│   │   ├── Screens.kt                  #     Which screen is where, opening them on their displays, closing them all together
│   │   ├── NativePad.kt                #     The controller as one standard-layout gamepad (window.__rpgNativePad)
│   │   ├── Updater.kt                  #     Checks /downloads/rpg-console.json and installs a newer APK
│   │   └── Settings.kt                 #     The server address
│   ├── docker/Dockerfile               #   Android build tools image (JDK 17, SDK 34, Gradle 8.7)
│   ├── build.sh                        #   Builds dist/rpg-console.apk + dist/rpg-console.json in Docker
│   ├── gradle.properties               #   Gradle settings
│   ├── settings.gradle.kts             #   Gradle project settings
│   ├── make-keystore.sh                #   Makes the signing key once (keystore/, outside git)
│   └── README.md                       #   How it works, building, publishing, installing
├── Desktop/                            # Electron desktop client (thin client over the web app), v1.0.3
│   ├── assets/                         #   Icons
│   │   ├── icon.png                    #     App icon (512px, source for the Windows .ico)
│   │   ├── tray.png                    #     Tray icon 16px
│   │   └── tray@2x.png                 #     Tray icon 32px (high-DPI)
│   ├── src/                            #   Application source
│   │   ├── main/                       #     Main process
│   │   │   ├── certs.js                #       Per-host TLS trust, pinned by fingerprint
│   │   │   ├── config.js               #       JSON settings store in userData
│   │   │   ├── downloads.js            #       Native save dialogs for backups/exports
│   │   │   ├── ipc.js                  #       Every channel the renderer can reach
│   │   │   ├── main.js                 #       Lifecycle, single instance, permission policy
│   │   │   ├── menu.js                 #       Application menu (rebuilt on display change)
│   │   │   ├── session-store.js        #       Shared login state across windows
│   │   │   ├── shortcuts.js            #       Global hotkeys
│   │   │   ├── telemetry.js            #       Launch install report (once a day; Settings switch turns it off)
│   │   │   ├── tray.js                 #       Tray icon and menu
│   │   │   └── windows.js              #       Window roles, geometry, navigation policy
│   │   ├── preload/                    #     Preload scripts
│   │   │   ├── app-preload.js          #       Web-app windows — the sessionStorage mirror
│   │   │   └── ui-preload.js           #       Setup/settings — the configuration API
│   │   └── renderer/                   #     The app's own local pages
│   │       ├── error.html              #       Offline screen (auto-retries every 20s)
│   │       ├── error.js                #       Offline screen logic
│   │       ├── settings.html           #       Shortcuts, tray, maintenance
│   │       ├── settings.js             #       Settings logic + hotkey capture
│   │       ├── setup.html              #       First-run server picker
│   │       ├── setup.js                #       Server probe + host-mismatch warning
│   │       └── ui.css                  #       Shared styling (the web app's navy-and-gold default colours)
│   ├── test/
│   │   └── e2e-window-reuse.js         #   Electron end-to-end check: notification window reuse
│   ├── .gitignore                      #   Ignores node_modules/ and dist/
│   ├── README.md                       #   Build, run, and how the session mirror works
│   ├── package-lock.json               #   Dependency lockfile
│   └── package.json                    #   Electron + electron-builder config
├── args/                               # GOTCHA: behaviour settings
│   └── README.md                       #   Layer overview / placeholder
├── context/                            # GOTCHA: domain knowledge
│   └── README.md                       #   Layer overview / placeholder
├── data/                               # GOTCHA: memory store
│   └── memory.db                       #   Searchable SQLite memory (committed)
├── goals/                              # GOTCHA: process definitions
│   ├── build_app.md                    #   Greenfield build workflow (ATLAS)
│   ├── char_sheet_dev.md               #   Feature/bugfix/optimization workflow
│   ├── extend_db_backup_uploads.md     #   Backlog: bundle public/uploads/ into raw DB backup
│   ├── fix_map_export_memory.md        #   Backlog: fix map export/import OOM via streaming
│   ├── new_dev_machine_setup.md        #   Setting up a second development machine
│   └── manifest.md                     #   Goals index
├── hardprompts/                        # GOTCHA: reusable instruction templates
│   └── README.md                       #   Layer overview / placeholder
├── memory/                             # GOTCHA: persistent memory
│   └── MEMORY.md                       #   Session-start index (daily logs are untracked)
├── tools/                              # GOTCHA: execution scripts
│   ├── maps/
│   │   └── relink_map_pictures.py      #     Relink prepared maps to pictures still on disk (dry run unless --apply)
│   ├── memory/                         #   Memory tool scripts (Python)
│   │   ├── __init__.py                 #     Package marker
│   │   ├── embed_memory.py             #     Generate embeddings for search
│   │   ├── hybrid_search.py            #     Keyword + vector search
│   │   ├── memory_db.py                #     SQLite memory store CRUD/search
│   │   ├── memory_read.py              #     Load MEMORY.md + recent logs
│   │   ├── memory_write.py             #     Write events / facts / logs
│   │   └── semantic_search.py          #     Vector similarity search
│   ├── manifest.md                     #   Tools index
│   └── requirements.txt                #   Python dependencies
├── docs/screenshots/                   # README screenshots
├── .dockerignore                       # Docker build ignore rules
├── .env.docker                         # Docker environment template
├── .env.template                       # General environment template
├── .gitignore                          # Git ignore rules (root)
├── CHANGELOG.md                        # Release history, numbered by FRONTEND_VERSION
├── CLAUDE.md                           # System handbook (GOTCHA framework + release/memory protocol)
├── DOCKER.md                           # Docker deployment guide
├── Dockerfile.dev                      # Development Docker image
├── FEATURES.md                         # Historical: the original single-file backup
├── LICENSE                             # Business Source License 1.1
├── README.md                           # Project readme
├── docker-compose.yml                  # Docker Compose configuration
├── docker-start.sh                     # Start helper script
├── docker-stop.sh                      # Stop helper script
├── renew-cert.sh                       # Let's Encrypt renewal (PM2-aware)
└── structure.md                        # This file
```

---

## Top-Level Layout

| Path | Purpose |
|---|---|
| `Application/` | The web application — server, database layers, frontend, tests |
| `Android/` | The Android app: both console screens from one icon on a two-screen handheld, the whole app on a phone |
| `Desktop/` | The Windows desktop client (Electron thin client) |
| `args/` `context/` `goals/` `hardprompts/` `tools/` | The [GOTCHA framework](CLAUDE.md) layers that drive how the project is built and maintained |
| `data/` `memory/` | Persistent cross-session memory (committed index + SQLite store) |
| `CLAUDE.md` | System handbook: framework, frontend release process, memory protocol |
| `CHANGELOG.md` | What each frontend release shipped |
| `DOCKER.md` / `Dockerfile.dev` / `docker-compose.yml` | Docker deployment (local development) |
| `renew-cert.sh` | Let's Encrypt certificate renewal |

## Inside `Application/`

| Path | Purpose |
|---|---|
| `server.js` | Express entry point; injects the cache-busting `?v=N`, redirects retired pages, wires route modules |
| `server/routes/` | 18 route modules, each `register(app, ctx)` |
| `db/campaignsdb.js` | Campaign registry — the only cross-tenant database (also holds login sessions) |
| `db/campaign-store.js` | Per-campaign database handles, provisioning, bootstrap migration |
| `db/localdb.js`, `db/mediadb.js`, `db/storiesdb.js` | Per-campaign SQLite data layers (factories) |
| `lib/request-context.js` | AsyncLocalStorage campaign scope + the db proxies routes use |
| `lib/auth.js`, `lib/sessions.js` | Who a request is: session tokens and the checks routes call |
| `lib/realtime-audience.js` | Which live events each connection may receive |
| `public/` | All served HTML/CSS/JS and the companion PWA |
| `public/js/index/` | 16 character-sheet modules |
| `public/js/table/` | 19 virtual-table modules |
| `public/js/lib/` | 19 shared frontend helpers (escaping, dice engine, chat render, private messages, calendar, weather, …) |
| `tests/` | 64 Vitest unit + API files (1705 tests) |

## Retired pages

The loot and merchant managers merged into the **Treasury** (`/treasury.html`). Their files are still in the tree:

| Still present | State |
|---|---|
| `public/loot.html`, `public/merchant.html` | Unreachable — `server.js` 301-redirects both to `/treasury.html` |
| `public/js/loot.js`, `public/js/merchant.js`, `public/css/loot.css`, `public/css/merchant.css` | Orphaned assets, no longer loaded by any page |
| `server/routes/loot.js`, `server/routes/shop.js` | Still registered so a browser running cached pre-merge assets keeps working |
| `loot_items`, `shop_items` tables | Left intact as a rollback path after the one-time migration into `treasury_items` |

All of the above are removed once every client reports the current `FRONTEND_VERSION`.

The **AI Dungeon Master** was retired in v236 and its code has since been removed from the
repository (it is still in the git history, up to commit 44fe15d). Its URLs return 404.

> **Not in the tree:** runtime content created at install/use time is git-ignored — `node_modules/`, the campaign registry (`campaigns.db`) and every per-campaign database under `data/campaigns/<id>/`, plus the retained pre-multi-tenant copies (`localdb.db`, `characters.db`, `media.db`, `stories.db`), uploaded assets under `public/uploads/` and `public/story-images/`, environment files (`.env`), and the dated memory logs under `memory/logs/`. These are created on first run / during play.
