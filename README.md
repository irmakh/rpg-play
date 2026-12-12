# RPG Play — Virtual Tabletop for Fifth-Edition Games

[![Node.js](https://img.shields.io/badge/Node.js-20-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![Express](https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com)
[![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://www.sqlite.org)
[![Electron](https://img.shields.io/badge/Electron-44-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org)
[![JavaScript](https://img.shields.io/badge/Vanilla_JS-no_build_step-F7DF1E?style=flat-square&logo=javascript&logoColor=black)](#tech-stack)
[![PWA](https://img.shields.io/badge/PWA-installable-5A0FC8?style=flat-square&logo=pwa&logoColor=white)](#console--two-screen-handheld-mode-console)
[![Android](https://img.shields.io/badge/Android-console_app-3DDC84?style=flat-square&logo=android&logoColor=white)](#android-app-android--two-screen-handhelds-and-phones)
[![Vitest](https://img.shields.io/badge/Vitest-1856_passing-6E9F18?style=flat-square&logo=vitest&logoColor=white)](#tech-stack)
[![Docker](https://img.shields.io/badge/Docker-compose-2496ED?style=flat-square&logo=docker&logoColor=white)](#option-a--docker-recommended-for-local--lan-play)

A self-hosted web app for running fifth-edition (5e) tabletop sessions. It hosts any number of **campaigns**, each a fully separate world with its own DM password and its own data. Every campaign bundles a full character sheet, a shared virtual battle map, a real-time initiative tracker, a monster library, a treasury for loot and shop items, a synced music player, handouts with blind skill checks, a comic-style story builder with image and video panels, and a mobile companion — all kept live across every connected browser with no external cloud required.

Vanilla JS, no build step, no framework. Runs on SQLite by default; nothing to provision.

<!-- index:start -->
## Contents

- [Play it as a desktop app](#play-it-as-a-desktop-app)
- [Feature Overview](#feature-overview)
  <br>[Campaigns](#campaigns---the-front-door) · [Character Sheet](#character-sheet-indexhtml) · [Virtual Table](#virtual-table-tablehtml) · [DM Dashboard](#dm-dashboard-dmhtml) · [Calendar](#calendar-eventshtml--dm-only) · [Player Calendar](#player-calendar-tab-on-indexhtml) · [Handouts](#handouts-handoutshtml--dm-only) · [Treasury](#treasury-treasuryhtml--dm-only) · [Maintenance](#maintenance-maintenancehtml--dm-only-unlisted) · [Map Prep](#map-prep-prepare-maphtml--dm-only) · [Waiting Screens](#waiting-screens-waiting-screenshtml--dm-only) · [Monster Library](#monster-library-monstershtml--dm-only) · [Spell Library](#spell-library-spellshtml--dm-only) · [Music & Sound Player](#music--sound-player-playlistshtml--dm-only) · [AI Dungeon Master](#ai-dungeon-master--retired) · [Stories](#stories-storieshtml--password-protected) · [Console](#console--two-screen-handheld-mode-console) · [Android App](#android-app-android--two-screen-handhelds-and-phones) · [Desktop App](#desktop-app-desktop--windows)
- [Authentication & Security](#authentication--security)
  <br>[Who can log in as what](#who-can-log-in-as-what) · [What needs a login](#what-needs-a-login) · [Session tokens](#session-tokens--the-password-is-checked-once) · [A maths problem on every login](#a-maths-problem-on-every-login) · [Lockout, hashing and headers](#lockout-hashing-and-headers)
- [Pages at a Glance](#pages-at-a-glance)
- [Storage](#storage)
- [Deployment](#deployment)
  <br>[Option A](#option-a--docker-recommended-for-local--lan-play) · [Option B](#option-b--pm2-production--https-server) · [HTTPS / SSL](#https--ssl-lets-encrypt)
- [Desktop Client](#desktop-client-windows)
- [Android App](#android-app)
- [Environment Variables](#environment-variables)
  <br>[Install reporting](#install-reporting)
- [Tech Stack](#tech-stack)
  <br>[Frontend cache-busting](#frontend-cache-busting)
- [Project Structure](#project-structure)
- [Troubleshooting](#troubleshooting)
<!-- index:end -->

![The virtual table — a battle map with player and monster tokens, HP bars and conditions, the initiative tracker on the left and the dice-mode switch in the toolbar](docs/screenshots/virtual-table.webp)

---

## Play it as a desktop app

> **RPG Play ships with a native Windows desktop client.** It is the best way to run a
> session as the DM: real windows instead of browser tabs, one per screen.

[![Electron](https://img.shields.io/badge/Windows_desktop_client-Electron_44-47848F?style=for-the-badge&logo=electron&logoColor=white)](#desktop-client-windows)

The desktop client is a **thin client**: it renders the pages this server already serves,
so the web app stays unchanged and nothing needs redeploying when the desktop app changes.
What it adds over a browser:

- **Multi-monitor windows** — the table, DM panel, sheet, monsters, treasury, stories and
  console each open as a separate native window that remembers its size, position, monitor,
  fullscreen state and zoom. The table and second screen open on a secondary display by default
- **Global hotkeys** (`Ctrl+Alt+T/D/C/R`) reach a window while another application has focus
- **Tray icon**, application menu, real fullscreen, per-window zoom, and native Save dialogs
  for backups, map exports and character XML
- **First-run setup** asks for the server address and validates it; self-signed certificates
  are trusted per host after an explicit prompt and pinned by fingerprint

Anyone already using the web app on Windows is offered the download from the character
sheet's nav menu; the link stays hidden on every other platform, and inside the desktop
client itself.

**[Build instructions and artifacts &rarr;](#desktop-client-windows)** &nbsp;·&nbsp; **[Full desktop docs &rarr;](Desktop/README.md)**

---

## Feature Overview

### Campaigns (`/`) — the front door

![The campaign picker with the demo campaign selected — its cover, description, counts and the login panel](docs/screenshots/campaigns.webp)

The server hosts any number of **campaigns**, and each one is a fully separate tenant: its own characters, table, initiative, monsters, treasury, calendar, weather, maps, sounds, chat and stories — and its own DM password.

- `/` opens the **campaign picker**: a list of every campaign on the left, the selected campaign's cover, description and stats on the right
- Selecting a campaign shows its detail and its login (Character tab / DM tab). Logging in scopes the whole app to that campaign
- **Each campaign has its own DM password**, stored hashed in `campaigns.db`. A DM password grants nothing in any other campaign
- The server-wide `MASTER_PASSWORD` env var is the **super-admin** key: it unlocks any campaign, is required to create or delete campaigns, and is the recovery path when a campaign's DM password is lost
- **⚙ Campaign settings** (needs that campaign's DM password): rename, edit the description, upload a cover image, change the DM password
- **Deleting** a campaign needs the admin password *and* the campaign name typed exactly; the last remaining campaign cannot be deleted
- Every page header carries a campaign badge; clicking it — or logging out — returns to the picker

**How isolation works.** Each campaign owns a directory of SQLite files:

```
Application/
├── campaigns.db                      # registry: names, covers, hashed DM passwords
└── data/campaigns/<campaignId>/
    ├── localdb.db                    # characters, table, treasury, monsters, calendar…
    ├── media.db                      # chat images + the table map blob
    ├── stories.db                    # the comic/story builder
    └── aiDM.db                       # only if the campaign used the retired AI DM — no longer opened, still in raw backups
```

Nothing filters by a `campaign_id` column, so there is no `WHERE` clause to forget: a request simply never holds a database handle that reaches another campaign. Real-time events are filtered the same way — a token move in one campaign is never delivered to another campaign's table.

Uploaded images and audio are split the same way: new uploads land in `public/uploads/<campaignId>/<kind>/`. Files written before the split are still in the flat `public/uploads/<kind>/` and still resolve, because every stored reference is a full path — they were deliberately not migrated, since a shared file may belong to more than one campaign. Deleting a campaign removes its databases but **leaves its uploads on disk**: media is the part a DM cannot regenerate, and an unwanted folder is trivially removed by hand.

### Character Sheet (`/index.html`)

- Full 5e sheet: ability scores, skills, saving throws, HP, AC, speed, initiative — all auto-calculated
- Proficiency bonus auto-derived from level; **spell slots fill in from the class and level** (multiclass included) and show as dots you tap to spend or get back
- **Actions tab** — aggregates weapon attacks, action-flagged spells, and freeform **custom actions** into one combat panel. Custom actions carry a category (action / bonus / reaction / other), description, dice, and limited-use tracking with short/long-rest recharge
- Weapon attacks table with custom dice rolls; weapon notes shown in the damage chat message
- Equipment / magic items panel: equipped items feed AC, initiative, and speed auto-calc; spell-bonus items supported
- **Spells tab** — add spells from the campaign's [spell library](#spell-library-spellshtml--dm-only) or type your own, or import 5etools spell JSON. Each spell keeps its casting time (action / bonus action / reaction / ritual), components, full description and where it came from (class, race, feat such as *Magic Initiate*, item). Mark spells **prepared**, **always prepared** (a feat, subclass or item grants it) or **can be cast for free** (with its own uses and short/long-rest recharge); Warlocks and Sorcerers have no preparing
- **Class rules** — Warlock Pact Magic slots and Mystic Arcanum, Sorcerer sorcery points, Font of Magic and Metamagic, all read from the Class field; rituals can be cast without being prepared
- **Cast a Spell** — one button opens a pop-up of the spells you can cast, with their details; pick the slot level (spent levels are greyed out), Metamagic if you have it, and cast. The slot is spent for you and a spell card goes to chat with attack, save and damage buttons, scaled for the slot
- Portrait upload plus media attachments (images, video) with a fullscreen lightbox; videos autoplay with controls
- Inventory with search, Equipped and Carried groups, features & traits, background, and notes tabs
- **On a phone**: one slim bar, a compact hit point strip, and a bottom bar with Main, Spells, Items, Chat and More
- Dice rolling with full 3D animation, broadcast live to the virtual table; advantage / disadvantage dual-die rolls; per-character roll history
- **Critical hits (5e rules)** — a natural 20 on an attack makes the next damage roll a crit: the damage dice are rolled twice and the modifiers added once (`1d8+3` → `2d8+3`), marked **(Crit)** in chat and history
- Import / export character as XML (D&D Beyond–compatible) — round-trips custom actions and spell action/duration fields, and prompts update-vs-new-copy on a same-name import
- Per-character password protection (set / change / remove); multiple characters selectable from a list
- Player-facing tabs: **Treasury** (one tab with a Free Loot / Shop switch — claim dropped items for free or buy with in-character currency; item images, and unidentified items shown as such), **Initiative** (slide-out tracker with roll submission), **Calendar** (Calendar of Harptos — DM events plus your own journals with media)
- Real-time chat: free text or `/r NdS+M [label]` dice rolls (e.g. `/r 2d6+3`, `/r d20 Stealth`), typed damage with `/dmg 1d6 piercing, 2d8 fire`, and critical damage with `/crit 1d8+3 slashing`
- **Private messages** — every chat box (sheet, table, DM panel, both console screens) has a recipient picker. *Everyone* is the default; pick the DM or a character and only the sender, the recipient and the DM can read it. The picker returns to *Everyone* after each private message
- **Display templates and UI size** (every page): the default navy-and-gold look plus 20 colour templates, and a UI size from 50% to 135% that scales text and layout together - both from the palette button in the page header. The choice lasts for the browser tab (on the console screens, for the device); quick-nav buttons to the Table and Stories

### Virtual Table (`/table.html`)

![The table with the chat dock open — rolls from the sheets and the table arrive live, a natural 20 marked as such, under the running initiative order](docs/screenshots/table-chat.webp)

- Shared battle map with a configurable grid overlay; upload any image as the background
- Token system for PC / NPC / monster tokens, each with a portrait (thumbnails auto-generated on upload)
- **Open token movement** — anyone can drag any token (no ownership, monster, or turn gating), with a 100 ms hold delay to avoid accidental drags and a single-level **Undo** button to snap the last move back
- Movement distance is measured **Euclidean** (matching the ruler), reset per turn; dragging a token shows the distance as you go, in and out of combat
- **Getting around** — the mouse wheel zooms where the pointer is, Space + drag (or the middle button) pans from any tool, pinch zooms on touch screens, and the map glides to the acting token when the turn changes
- **Reachable by keyboard** (every page) — Tab reaches rows, calendar days and rolls as well as buttons, and Enter or Space does what a click does; every field has a name for screen readers
- **Keyboard shortcuts** — a key per tool (V H R P D M), N / B for next and previous turn (DM), arrow keys and Ctrl + Z for token moves, `?` for the full list
- **Token right-click menu** — damage/heal, conditions, hide/show, roll initiative, remove; or select a token and just type a number (`7` damages, `+7` heals). Hovering a token shows a summary card
- The table remembers your zoom, tool and open panels between visits
- Token HP panel: damage, heal, temp HP, death saves, and live **AC display**; per-token HP bar overlay (green → yellow → red)
- **Move tool also selects** — clicking a token selects it (a dedicated Select tool is no longer needed)
- Monster names hidden from players — shown as an identifier (e.g. "Goblin #2"), editable by the DM from the side panel; per-monster visibility toggle in real time
- **Details panel** — click a token: hit points, conditions and turn marks stay on top, and named buttons open Attack, Spells, Rolls, Items, Features, Handouts and (DM) Token. Saves, skills, ability checks, damage and initiative all roll from here. A persistent **dice-mode setting** (Normal / Adv / Dis / Ask, default **Ask**) behind the button beside the dice roller applies to every roll; the button shows the mode in force
- Right-panel sections use the same section headers as the character sheet (Conditions, HP, Temp HP, etc.), with the Bulk Edit panel mirroring the same controls for multi-token edits
- **Multi-select (DM)** — shift+click tokens, or drag a box with the **Multi** tool (shift+drag adds to it), to build a selection; the token already selected before the first shift+click is kept in it. Bulk HP, conditions, show/hide, group initiative and group checks/saves act on every selected token
- **Equipment wear/unwear** in the right panel — toggling items recomputes AC, initiative, speed, and spell DC and syncs to the token
- **Monster actions panel** — each action has a **Use** button that posts the action text and a damage roll to chat; players' custom actions have the same **Use** button
- Click a weapon row to roll the attack, then a **Miss / Roll Damage / Crit** prompt
- **Cast a Spell** on the Combat tab of the right panel, with the spell slots beside it: the same pop-up as the character sheet, spending the slot and posting the spell card to chat
- **Monsters cast too (DM)** — a monster whose stat block has spellcasting (as a list, or only as text in a *Spellcasting* action) gets a **Spellcasting** section in its panel: Cast a Spell, what is left of each At will / N per day / slot group, and **Rest** / **Rest all monsters**. Each token keeps its own uses, so two Mages run out separately; players never see a monster's uses
- **Critical damage** — on a natural 20 the prompt turns red and leads with **Crit**: every damage die is rolled twice, modifiers are added once (5e rules), and typed parts all double (`1d6 piercing, 2d8 fire` → `2d6 piercing, 4d8 fire`). A monster's nat-20 attack carries the crit to its next damage roll; the **Next damage is a crit** switch in the dice settings covers anything else (Champion 19–20, a paralysed target)
- **3D dice** — animated icosahedron (d20) and pentagonal-trapezohedron (d10), shown for every roll including those broadcast from the character sheet; a switch in the dice settings toggles the animation on/off
- **Group rolls (DM)** — select multiple tokens and trigger a single ability check or saving throw; each token rolls by its own bonus and the results post as one combined chat message from the DM, headed with the roll count ("DEX Save — 3 rolls"). Results of tokens hidden from players go in a separate DM-only message; group initiative is DM-only, like single-token initiative
- **Hidden tokens stay hidden** — any roll the DM makes for a token hidden from players (attack, damage, save, check, a monster's Use card, its 3D dice) goes to the DM only, as do hidden tokens' results in a group roll
- **Notifications** — the bell (every page) keeps rolls, chat, loot, handouts and turn alerts. A burst of rolls from one person folds into one row ("Aliyr rolled 12 times") that lists each roll, newest first; a group roll is the same kind of row, one line per token ("DM rolled 3 times": "Goblin 15 (DEX Save)", …). Rolls and chat lines also **pop up** at the top centre of the screen, one per roll, in the same pop-up the table uses for its own messages: pop-ups stack, newest on top, and stay 30 seconds or until closed (a switch in the bell's settings turns them off)
- **Pop-out panels** (View menu) — pop the initiative/chat sidebar, the right token panel, or the chat bar into a separate browser window; the real DOM node moves across windows and keeps updating over SSE. The popped-out character sheet uses a dedicated responsive "magazine" layout
- Fog-of-war regions and hidden map items (traps, chests, doors, notes): DM reveals or re-hides per region/item; hovering a panel entry highlights its spot on the canvas
- Drawing tools (freehand, line, arrow, rectangle, circle with colour/weight), ruler, ping marker, zoom
- Prepared-map selector loads a preset from Map Prep
- **DM shared-media reveal** — sending an image opens a draggable reveal card on every client (drag is local-only)
- Left sidebar for initiative, with a collapse toggle; on a computer the chat sits on the right under **Details**, with a line to drag between them. It opens and closes only by hand, whether or not a token is selected. View has **Chat at the bottom** for the old place, which windows under 1000 pixels wide also use
- **Waiting screens** — the DM parks the table on a full-bleed image between scenes (`⏸` in the toolbar). Players get the image over the map and the left sidebar and keep their character panel, so they can still roll; the DM keeps the map and carries on arranging it. See [Waiting Screens](#waiting-screens-waiting-screenshtml--dm-only)
- **My sheet** — a player can open their own character sheet in the right panel at any time, whether or not their character has a token on the map
- DM unlock via master password; the DM can also **log in as any character** using the master password

### DM Dashboard (`/dm.html`)

![The DM dashboard — tools grouped by At the table / Prepare / Manage, over media sharing and the chat](docs/screenshots/dm-dashboard.webp)

- Every DM tool one click away, grouped **At the table** (Table, Waiting Screens, Music), **Prepare** (Map Prep, Monsters, Spells, Handouts, Calendar) and **Manage** (Characters, Treasury, Music Library). Initiative is run on the [table](#virtual-table-tablehtml), monsters on the [Monster Library](#monster-library-monstershtml--dm-only)
- Media sharing: drag-and-drop image / video → shared instantly to the table
- DM chat: free text or `/r` rolls (broadcasts the 3D animation to all screens); **per-message delete** removes it from every client live
- Data backup / restore: per-section JSON export (characters, monsters, treasury, maps, waiting screens, handouts, spells, events, music, chat and its media), non-destructive merge import; treasury backups carry item images, and older `shop` / `loot` backup files still restore
- **Raw database backup:** one-click download of all SQLite databases (`localdb`, `media`, `stories`, plus any old `aiDM` file) as-is, bundled into a single streamed `.tar.gz` for full off-site backup (uploaded media under `uploads/` is stored separately and not yet included)
- Display templates and UI size, as on every page

### Calendar (`/events.html`) — DM only

- Full **Calendar of Harptos** (Forgotten Realms): 12 months × 30 days as three tendays × 10 columns
- Festival rows between months: Midwinter, Greengrass, Midsummer, Shieldmeet (leap years), Highharvestide, The Feast of the Moon
- Dale Reckoning year names for years 1–1600 (e.g. 1492 DR — Year of Three Ships Sailing)
- **Campaign date control:** advance a day at a time or jump to any date/festival; current date highlighted in gold
- **Events:** title, description, type (session / combat / travel / milestone / rest / note), public or DM-only; public events broadcast live to player calendars over SSE
- **Media attachments:** attach images, video, or audio to any event (one per upload, 25 MB cap; images get auto-generated thumbnails)
- **Daily weather roller:** roll temperature, wind and precipitation for any date — each gets its own d20 against configurable thresholds, with temperature swinging from a "session normal" baseline and precipitation falling as snow below freezing. Set a day manually instead if you prefer. Results are logged per day and shown as icons on the calendar grid with a hover breakdown

### Player Calendar (tab on `/index.html`)
- Calendar showing DM-published public events, the player's own journals, and the current campaign date (live via SSE)
- **Player journals** — players author their own dated entries from the calendar (**+Journal** button). A journal defaults to **shared** (visible to everyone) or can be kept **private** (visible only to the DM and its author); each entry can carry media attachments. Players can edit and delete only their own journals
- Visibility rule: a viewer sees an event if they are the DM, the event is public, or they authored it
- Click a day to filter its events; **Go to Today** jumps back to the campaign date; ← / → month navigation
- Weather icons on each day the DM has rolled, with the same hover breakdown; the virtual table also carries a toolbar widget showing the current day's weather

### Handouts (`/handouts.html`) — DM only

![A handout — one prompt, a blind skill check, and two bodies: what they read on a success and what they read instead on a failure](docs/screenshots/handouts.webp)

- Author a handout with a title, an optional **prompt** shown before any check, and **two bodies**: one for a successful skill check, one for a failure. Each body takes its own image.
- Hand it to selected characters (or the whole party); every recipient is tracked independently.
- **Optionally require a skill check.** The check is **blind**: the player presses a neutral *Examine* button and never learns which skill was tested, what the DC was, or what they rolled. The roll happens on the server using the character's own modifier, so it cannot be forged.
- **You decide the outcome.** The DM screen lists every recipient with their total and, if you set a DC, a suggested result — but nothing reaches a player until you press **Success** or **Fail**. There is an *Apply all suggested* shortcut, and you can overrule any roll.
- Rolls are logged to chat as **DM-only**, so players never see each other's results.
- Re-tag an outcome at any time, send a recipient back to *pending* to grant a re-roll, or recall the handout entirely.
- A handout with no skill check is simply readable the moment you hand it out.
- Players see it pop up on the **table screen** and keep it in a **📜 Handouts tab** on their character sheet, with an unread badge. A handout pops **once** — reloading the page does not replay it. It surfaces again only when there is genuinely something new: you re-send it, or you change its outcome.
- **One dialog for the whole handout.** The 📜 button in the table toolbar opens it: pick a handout, tick any mix of characters (with **All** / **None**) and give it to all of them at once — then watch their checks arrive **live** and resolve each one with **Success** / **Fail** right there. Every character appears once: a tick box if they do not hold it yet, or their roll, the DC’s suggestion and the verdict buttons if they do. *Apply suggested* clears the whole queue at once. Nothing needs a token selected.
- **Run it all from the map.** The right-hand character panel on the table gains a **Handouts** tab beside Items. Rows collapse to a single title line to fit the narrow panel — anything awaiting attention opens itself, and ⌄ / ⌃ expand or collapse the lot. Select a player's token as DM and you get their handouts with the roll, the DC's suggestion, and Success / Fail / re-roll / recall — plus a *Hand Out* list to give them a new one, without leaving the map. A player selecting their own token sees the same tab with their history and the Examine button. The tab shows a dot and a count when something needs attention.

### Treasury (`/treasury.html`) — DM only

![The treasury — players' loot requests along the top, piles on the left, the pile's items with their prices in the middle, and the selected item's picture, kind, where it is, description and weapon properties on the right](docs/screenshots/treasury.webp)
One catalogue for everything you hand out, replacing the separate Merchant and Loot managers. Every item carries the full 5e data set — type, price (PP/GP/EP/SP/CP), stock, AC / initiative / speed / spell bonuses, attunement, weapon damage and properties, description — plus a **distribution mode** you flip in place:

| Mode | Players see it | Cost |
|---|---|---|
| **Hidden** | no | — |
| **Free Loot** | yes | free, claimed once per character |
| **Shop** | while the shop is open and its tag is on sale | in-character currency |

- **Master–detail workspace:** searchable, tag-grouped sidebar with mode filter chips; the selected item is edited inline (no modal)
- **Claiming free loot creates a real inventory item**, exactly like a purchase — a claimed weapon arrives with its attack and damage worked out against the character's own stats. Stock governs how many can take it: `1` disappears after the first claim, a higher number counts down, `-1` is an open offer to the whole party
- **Item images:** drop or pick a picture per item (JPEG/PNG/GIF/WebP, 25 MB); players see a thumbnail in the list, the full size in the detail view, and can open it in the lightbox — and it follows the item into their inventory
- **Unidentified items:** leave *description visible* off and players see the item's name marked **(unidentified)** along with its kind, price and stock — the description, magic bonus, damage dice, properties and bonuses stay hidden, even from anyone who claims or buys it. The redaction happens server-side, so nothing identifying is sent to the browser at all. Turn it on and everything is revealed at once, including on copies players already hold
- **Multi-tag shop:** open the shop for any combination of tags (or all of it); a tag picker shows how many items each tag has for sale
- Bulk text import, bulk tag / mode assignment, bulk delete, multi-select
- **Ledger:** claims and purchases interleaved in one history — who took what, when, and for how much
- Legacy `/merchant.html` and `/loot.html` redirect here

### Maintenance (`/maintenance.html`) — DM only, unlisted
- Hidden diagnostics page (no link anywhere) gated by the master password on every request
- Lists every connected real-time client: IP, identity (DM or character name), login time, current page, transport (WebSocket / SSE), user agent
- Shows the **frontend version each client has loaded** against the server's, highlighting anyone running stale assets
- Shows the **display template and UI size** each client's page is showing (v295), updated live when they change it
- Logs in by itself while the super admin session is still open (v300); Active sessions marks the Android app's remembered logins and names the app as *Console app · Android*
- **Force reload** — push a refresh to every client, or only to the outdated ones, so a release reaches phones without chasing people
- **Blocked addresses** — every address currently locked out of logging in, described in words ("Aliyr in Icewind Dale", "DM of Icewind Dale", "Whole address"), with a live countdown and **Unblock** / **Unblock address** buttons so a player who mistyped five times does not have to sit out the timer
- **Login activity** — the rolling 30-day audit of every login, failure, lockout and unblock, paged on the server (25 / 50 / 100 per page, remembered between visits; auto-refresh only on page 1)
- **Active sessions** — everyone signed in: who, which campaign, when they signed in and were last seen, address and browser. **End session** signs one browser out; **End all sessions** does it to everyone but you. Every ending is written to the login activity log
- Since v237 a connection's identity comes from its session token, not from what the page says about itself, so the connected-clients list shows who is really there
- **Installs** (v243) — the servers and desktop clients that sent an install report (see [Install reporting](#install-reporting)). Shown only on the licensor's server, which collects the reports

### Map Prep (`/prepare-map.html`) — DM only

![Map prep — fog regions, tokens and hidden items placed on a map before the session, ready to load to the table](docs/screenshots/map-prep.webp)

- Upload a map and set grid size; draw fog regions; **place tokens** (with portrait and visible/hidden state) and hidden items on the prep canvas
- Save named presets and load any to the live table instantly; export / import a map as `.map.json`; delete saved maps; load warning before overwriting the live map
- Prepared maps — the list and their images — are readable by the DM only; players see a map once it is loaded onto the table

### Waiting Screens (`/waiting-screens.html`) — DM only

![Waiting screens — named full-bleed images with an optional caption; the table is parked on one, and Bring players back returns them to the map](docs/screenshots/waiting-screens.webp)

Park the table on a full-bleed image between scenes — a title card while everyone
gets a drink, while the DM lays out the next encounter unseen.

- Define screens ahead of time: a name, an image, and an optional caption shown to players ("Back in 10")
- Show or close one from this page or from `⏸` in the table toolbar; deleting the screen that is showing brings the players back automatically
- **Players** see the image over the map and the left sidebar, and keep their character panel on the right — they can still roll, act and read their sheet. Music keeps playing, and the Now Playing bar with its seek and volume stays reachable
- **The DM** sees the map exactly as normal and keeps arranging tokens, fog and prepared maps. A banner shows which screen the players are on, with a *Bring them back* button
- The state lives in `table_state`, so it survives a reload **and** a server restart — a player who refreshes mid-break stays on the image
- The console's map screen (`/console/table-console.html`) is covered too; the console's second screen is the info/character panel and is deliberately left visible

**The map is withheld on the server, not just covered in the browser.** While a
screen is showing, a player's `GET /api/table` returns no map, no fog, no hidden
items and only their *own* token (their token still travels — the character panel
is built from it). The map image is refused on both `/api/table/map` and its
static `/uploads/maps/` URL, and the DM's own client fetches it with the DM
password and renders it from a blob, which an `<img src>` cannot do. Token
movement is not broadcast to players while parked.

> The live connection needs a login too (v237): the server knows who each
> connection is from its session token and delivers each event only to those
> meant to see it, so hidden tokens and DM-only rolls never reach a player's
> socket.

### Monster Library (`/monsters.html`) — DM only

- Two tabs: **My Monsters** (yours to edit, with filters for CR, type and size) and **3rd Party**
- **3rd Party monsters** — **Books…** imports whole 5etools bestiary books into the campaign (all 114 books are about 4,700 monsters). The files are downloaded, imported and discarded; adventure monsters built from another book's stat block come in whole. A book can be imported again to update it in place, or removed after a confirmation; monsters a token, initiative entry or prepared map still uses are kept. 3rd Party monsters cannot be edited, but go into initiative, onto the table (the **3rd Party** tab of Add Token) and onto prepared maps like your own, and cast their spells. **Copy to My Monsters** makes an editable copy
- Full stat blocks: abilities, skills, saves, senses, CR, HP, AC, speed, traits, actions, legendary actions (multi-line text renders correctly)
- Portrait upload; per-token portrait override; realtime updates of monster edits
- Import monsters from XML (D&D Beyond–compatible) — bulk, non-destructive merge
- **Single-monster JSON export** (portrait embedded) and **import** (auto-detected via `type: "monster"`), non-destructive
- Add any monster straight to initiative; search and filter by name; extra fields for vulnerabilities and initiative

### Spell Library (`/spells.html`) — DM only

- One spell library per campaign, which the character sheets pick spells from and the Cast a Spell pop-up reads descriptions from
- **Import from books** — tick 5etools books and every spell in them comes in, with its class lists. The files are downloaded, imported and discarded; nothing from 5etools is stored except the spells. Importing a book again replaces each spell in place, and **Remove** (after a confirmation) takes a book out of the library but keeps the spells a character has taken
- Add, edit and delete spells by hand, or import 5etools spell JSON

<p align="center"><em>Cast a Spell on the table: spent slot levels are greyed out, and the damage follows the slot chosen.</em></p>

### Music & Sound Player (`/playlists.html`) — DM only

- Upload audio and organise into named playlists; reorder, rename, delete tracks
- **DM playback on the table:** play / stop / seek (seek affects all listeners); **loop modes** (none / track / playlist auto-advance)
- All clients hear audio in real time; **now-playing bar** with track name, state, and duration; clients joining mid-track start from the current position
- Pop-out music popup; loading / playing / paused notifications broadcast to all clients

### AI Dungeon Master — retired

The AI DM was removed from the app in v236 (September 2026): its button and pages are
gone, and its code has since been removed from the repository (it is still in the git
history, up to commit 44fe15d). Existing `aiDM.db` files are not deleted and are still included in the raw database
backup.

### Stories (`/stories.html`) — password protected

- Comic-book story system for session recaps and campaign moments
- **Dashboard** — card grid (cover = first panel, title, cast, panel count, date) with character filter
- **Builder** (`/story-builder.html`) — title/description with debounced auto-save, **character cast multiselect by portrait**, per-panel image upload and caption, reorder ▲/▼, delete with confirm; images stored under `/story-images/{storyId}/{seqId}.ext`
- **Video panels** — a panel can hold an **MP4 or WebM video of up to 500 MB** instead of an image. The upload streams to disk with a progress bar, and each file is checked to be the format it claims. Videos play in place in the viewer (grid and strip) and can be a story's cover, where they show their first frame
- **Viewer** (`/story-viewer.html`) — grid or vertical strip layout, fullscreen lightbox, and a cast strip showing portrait / name / species / class
- Password gate on all three screens accepts the DM password or any character password (`POST /api/auth/verify-any`), which starts a real session just like the normal login; bypassed if already logged in

### Console — two-screen handheld mode (`/console/`)

![The console's map screen — a status line with whose turn it is, the tool and zoom, the shared map with tokens, and a command line with the move arrows](docs/screenshots/console-map.webp)

<p align="center">
  <img src="docs/screenshots/console-panel-turn.webp" width="270" alt="The info panel's Turn tab — the initiative order with each combatant's health, and the turn controls along the bottom">
  &nbsp;
  <img src="docs/screenshots/console-panel-token-health.webp" width="270" alt="The Token tab's Health part — damage, healing, temporary hit points and conditions for the selected token">
  &nbsp;
  <img src="docs/screenshots/console-panel-token-combat.webp" width="270" alt="The Token tab's Combat part — attacks and damage rolls for a character, with the Normal, Advantage and Disadvantage switch">
</p>

<p align="center"><em>The map on the top screen; the info panel on the bottom one, as the DM sees it: Turn, then the Token tab's Health and Combat parts.</em></p>

The console runs the table on a two-screen handheld (built for the AYN Thor): the **map**
on the top screen and an **info panel** on the bottom one. On the handheld it runs in the
**[Android app](#android-app-android--two-screen-handhelds-and-phones)** (one icon opens both
screens); the two pages also work as two browser windows on a PC. It has its own look, separate from the
rest of the app: true black for AMOLED screens, rows instead of cards, one condensed
typeface, and four colours that each mean one thing (blue = focus, amber = whose turn,
red = hostile or damage, green = health). The display templates and UI size from the
rest of the app work here too (the palette button on the launcher, the map's status line
and the info panel's More tab); each template recolours the console while keeping those
four meanings, and the map and the info panel follow one choice.

- **Launcher and login** (`/console/`) — one login form for all console screens, in the
  design of the main login page, with a campaign picker when the server hosts several.
  Two console windows on the same device share one login.
- **Map screen** (`/console/table-console.html`) — the shared table map inside a thin
  frame: a status line (whose turn, today's weather, notification count, tool, zoom,
  panel link), a Tools drawer, and a command line with move arrows and Undo move. Its
  dialogs (add token, dice roller, monster info) and a picture the DM shows everyone
  appear in the console's design.
- **Info panel** (`/console/table-secondary.html`) — six tabs and a notification bell:
  - **Turn** — the initiative order with health, a line about your own character, and
    the turn controls. A player gets *Roll my initiative*, and *End my turn* on their own turn.
  - **Token** — the selected token: Health (damage, healing, conditions), and for a
    player character the full sheet as **Skills**, **Combat** (attacks, actions, limited
    uses, short and long rest), **Spells** (slots, prepared spells and Cast a Spell) and **Items**
    (wear / take off). For the DM a monster gets **Rolls** and its **Stat block**, and
    every token **Manage** (initiative, hide, assign to a player, delete).
  - **Chat** — the shared chat with private messages and dice.
  - **Handouts** — players examine and read; the DM hands out and judges checks.
  - **Table** (DM) — initiative, prepared maps, every token's health, fog and hidden items.
  - **More** — music (what is playing, a per-device volume, and for the DM playlist,
    tracks, transport and the volume everyone hears), the gamepad buttons, and Log out.
- **Gamepad** — the handheld's buttons drive both screens, whichever one has them:
  D-pad moves a highlight on the panel, A presses, B goes back, L1/R1 change tab, X
  (twice) runs the turn action, Y opens dice; the left stick moves the selected token,
  the right stick slides the map, L2/R2 zoom, Start opens Tools, Select undoes a move.
  A keyboard works too (`[` `]` tabs, WASD move, IJKL slide, `-` `=` zoom, T, U, X, Y, Esc).
  Any button can be re-assigned on the More tab, for a device that numbers them differently.
- **Device check** (`/console/probe.html`) — shows the screen size, pixel ratio and
  gamepad buttons exactly as the browser reports them. No login needed.
- Safe-area padding for notched screens; pages and fonts are cached for offline start-up.
  The pages can still be installed as web apps, but Chrome refuses the second one while
  another app from the same site is installed - the Android app avoids that.

### Android App (`Android/`) — two-screen handhelds and phones

A small native app for Android 11+, built for the AYN Thor. Download it from
**`/downloads/rpg-console.apk`** on your server and install it (Android asks to allow
installs from the browser the first time).

- **One icon, both screens.** On a two-screen device it opens the console **map** on the top
  screen and the **info panel** on the bottom one. On a one-screen device (a phone) it opens
  the **whole RPG Play app** instead - campaigns, sheet, table and the rest.
- **One login, remembered.** With two screens only the top one shows the login form; the bottom
  one follows. A login in the app lasts until you log out, the super admin ends it, the password
  changes, or it goes 90 days unused - closing the app does not log you out.
- **The handheld's controller** is read by the app and handed to the map, so the console's
  buttons (and their remapping) work whichever screen was touched last.
- **Back opens the app menu**: Reload, Server address (the default is set at build time; it can
  point at any server, a local one too), Open info panel, Switch campaign, Maintenance, Check for
  updates, Exit.
- **Super admin**: *Maintenance* opens the maintenance page in its own window and *Back to
  campaign* returns without closing it, so both stay logged in. With a live super admin session,
  choosing a campaign offers **Enter as super admin** - no DM password.
- **Updates itself.** On start it reads `/downloads/rpg-console.json` and offers a newer version;
  one tap on Android's install screen updates it (Back → Check for updates checks on demand).
- **Closing any screen closes the app** - the other screens too - so nothing keeps running.
- Screens stay on, system bars are hidden, file pickers work, and links to other sites open in
  the browser.

Build, signing and publishing are below - see **[Android/README.md](Android/README.md)** for the
full picture.

### Desktop App (`Desktop/`) — Windows

Covered in full at the top of this file — **[Play it as a desktop app &uarr;](#play-it-as-a-desktop-app)**.

- Electron **thin client**: renders the pages this server already serves, so the web app is unchanged and nothing needs redeploying when the desktop app changes
- **Multi-monitor windows** — open the table, DM panel, sheet, monsters, treasury, stories, console and more as separate native windows; each remembers its size, position, monitor, fullscreen state and zoom. Table and Second Screen open on a secondary display by default
- **Global hotkeys** (`Ctrl+Alt+T/D/C/R`) reach a window while another application has focus; press again to minimise it
- **Tray icon**, application menu, real fullscreen, per-window zoom, and native Save dialogs for backups, map exports and character XML
- First run asks for the server address and validates it against `/api/config`; self-hosted certificates are trusted per host after an explicit prompt, pinned by fingerprint
- Build instructions below — see **[Desktop/README.md](Desktop/README.md)** for the full picture

---

## Authentication & Security

### Who can log in as what

- Login is always **scoped to a campaign**. The campaign picker at `/` is the front door; choosing a campaign sets a `campaign` cookie, and every later request is answered from that campaign only
- **Character tab:** name + password (first-login setup for passwordless characters). **DM tab:** that campaign’s own DM password
- **Two levels of DM authority:** a campaign DM password (hashed in `campaigns.db`, valid only in its own campaign) and the server-wide `MASTER_PASSWORD` super-admin key (unlocks any campaign, required to create or delete campaigns, and the recovery path for a lost DM password)
- The DM can also log in **as any character** by using a DM password in the character tab
- **The super admin can enter any campaign as its DM** without that campaign's DM password: with a live super admin session (logged in on the maintenance page), the campaign picker and the console login offer *Enter as super admin*. Logging out of that campaign leaves the super admin session alive
- `/login.html` still works and reads the campaign already selected; it redirects to the picker when there is none
- An API call made with no campaign selected answers `409 NO_CAMPAIGN`, and the frontend bounces to the picker
- **Stories** use a separate gate (`/api/auth/verify-any`) accepting the DM or any character password; it starts the same kind of session as the normal login, and is bypassed when already logged in
- **Creating a character is the DM's job**; the player sets their own password on first login
- Token movement on the table is intentionally **open to all players** (DM retains full control); DM-only controls stay hidden until the master password is entered

### What needs a login

A page can still be opened without logging in, but it cannot change anything or
follow the table live:

- **Live updates** (the WebSocket / event stream) need a session. Each event goes only to the people meant to see it — hidden tokens, DM-only rolls, notifications and private messages are filtered on the server
- **Anyone logged into the campaign** (the DM or any of its characters) may post to chat, share a chat image, roll the 3D dice, draw on the map or clear drawings, ping, move to the next / previous turn, add to a roll history and read the quick-roll stats the table shows for a token
- **DM only:** prepared maps (list and images), and everything on the DM pages
- Characters with no password stay open to view, as before
- Everything a player writes on their sheet, and everything in an imported stat block, is shown as plain text on every other screen — never as markup

### Session tokens — the password is checked once

Passwords used to travel as `X-Master-Password` / `X-Character-Password` headers on
**every** API call, and sat in `sessionStorage` for as long as the tab was open. They
no longer do. A password is now verified in exactly one place, `POST /api/auth/login`,
which hands back an opaque session token. That token now travels in the same headers
the password used to, so no call site changed — and a token is all the server will
accept.

- Tokens are `rpgs_` + 32 random bytes. Only their **SHA-256 is stored**, in a `sessions` table in `campaigns.db` — a stolen database yields no usable tokens
- **24 hours idle** (sliding) and **7 days absolute**, whichever comes first
- Still kept in `sessionStorage`, so closing the tab still logs out; HTML pages keep their auth guards. An expired token answers `401 SESSION_EXPIRED` and the page returns to login
- **Remembered sessions (the Android app only).** The app's login forms ask for `remember: true`: no fixed end, **90 days idle**. The app keeps the token on the device until logout. Never granted to a super admin session. The maintenance page lists them as *remembered*, and *End session* ends one like any other
- **The super admin's maintenance login** is kept for the browser tab (and on the device in the app), so the maintenance page logs in by itself while that session is still alive (24 hours idle)
- **`MASTER_PASSWORD` has no fallback.** The old hardcoded default is gone: if the env var is unset, the super-admin is simply disabled

### A maths problem on every login

Every password form in the app is fronted by an **in-house captcha** — the campaign
picker, both login tabs, campaign create / settings / delete, the mobile console's
login, the stories gate, and the DM gates on `/dm.html`, `/treasury.html`,
`/monsters.html`, `/events.html`, `/prepare-map.html`, `/playlists.html` and
`/maintenance.html`. It is a small arithmetic problem drawn with hand-coded stroke
glyphs, jittered and noised, rasterised to a PNG by `sharp`; single-use, and it expires
after 5 minutes. No third-party service, no external request, no new dependency.

### Lockout, hashing and headers

- **Failed-login lockout** (`lib/login-guard.js`) — 5 failures for the same address + account within 15 minutes locks that pair for 60 seconds, doubling on each further round to a 30-minute ceiling; 25 failures from one address locks the whole address. A correct password is still refused while locked (`429` with `Retry-After`), and the DM gets one notification per window
- **Async scrypt** (`lib/passwords.js`) — password hashing is deliberately slow (~50 ms), so it no longer runs on the synchronous path and blocks the event loop for everyone else
- **Security headers** on every response (`lib/security-middleware.js`), and `X-Powered-By` is off
- **Body limits by caller** — 1 MB for an anonymous request, the full 200 MB only once a session is proven, so an unauthenticated client cannot post a 200 MB body. An oversized body answers `413`
- The campaign cookie is `Secure` when served over HTTPS
- **Login audit** — every login, failure, lockout and unblock is recorded for 30 days and read back on the maintenance page

> **Upgrading from before this?** Set `MASTER_PASSWORD` in `.env` before restarting —
> there is no default any more — and expect every player to log in once, as
> pre-token sessions are dropped. Leave `TRUST_PROXY` unset unless a real reverse
> proxy sits in front of the server: with it on, a client can forge
> `X-Forwarded-For` and walk around the per-address lockout.

---

## Pages at a Glance

| Page | URL | Who |
|---|---|---|
| Campaign Picker | `/` | All users |
| Login | `/login.html` | All users |
| Character Sheet | `/index.html` | Players |
| Virtual Table | `/table.html` | Players + DM |
| DM Dashboard | `/dm.html` | DM |
| Calendar | `/events.html` | DM |
| Monster Library (own + 3rd Party) | `/monsters.html` | DM |
| Spell Library | `/spells.html` | DM |
| Map Prep | `/prepare-map.html` | DM |
| Waiting Screens | `/waiting-screens.html` | DM |
| Treasury (loot + shop) | `/treasury.html` | DM |
| Handouts | `/handouts.html` | DM |
| Music & Sounds | `/playlists.html` | DM |
| Maintenance (unlisted) | `/maintenance.html` | Super-admin |
| Stories | `/stories.html` | Any (password gated) |
| Story Builder | `/story-builder.html` | Any (password gated) |
| Story Viewer | `/story-viewer.html` | Any (password gated) |
| Console (two-screen mode) | `/console/` | All users |
| Console device check | `/console/probe.html` | Anyone, no login |
| Android app download | `/downloads/rpg-console.apk` (+ `rpg-console.json`) | Anyone |

---

## Storage

Local SQLite (`better-sqlite3`) with real-time over WebSocket. There is nothing
to configure and no cloud credentials to supply.

A hosted InstantDB backend used to sit behind a `DB_PROVIDER` switch. It was
retired in September 2026: it had drifted years behind — handouts,
notifications, weather, calendar events, map drawings and prepared maps were
never implemented there — and nothing ran it. `DB_PROVIDER` is now ignored with
a warning if it is still set. Backup files written under the old backend still
restore.

---

## Deployment

### Option A — Docker (recommended for local / LAN play)

**Prerequisites:** [Docker Desktop](https://www.docker.com/products/docker-desktop/)

```bash
git clone https://github.com/irmakh/rpg-play.git
cd rpg-play

cp .env.docker .env
# Edit .env — at minimum set MASTER_PASSWORD
```

```bash
./docker-start.sh
# or: docker-compose build && docker-compose up -d
```

Open `http://localhost:3000` (or whatever `HOST_PORT` you set).

**Docker commands:**
```bash
./docker-stop.sh            # Stop
docker-compose logs -f      # Live logs
docker-compose restart      # Restart
docker-compose build --no-cache && docker-compose up -d   # Rebuild
```

> **Note:** native addons (`sharp`, `better-sqlite3`) require a full rebuild when first added — `docker-compose build --no-cache` **and** `docker-compose down -v && docker-compose up -d`. Skipping `down -v` leaves the stale anonymous `node_modules` volume in place and the package stays missing.

---

### Option B — PM2 (production / HTTPS server)

**Prerequisites:** Node.js 18+, PM2 (`npm install -g pm2`)

```bash
git clone https://github.com/irmakh/rpg-play.git
cd rpg-play/Application

npm install

cp .env.example .env
# Edit .env with your values
```

```bash
pm2 start server.js --name dnd
pm2 save
pm2 startup   # auto-start on reboot
```

---

### HTTPS / SSL (Let's Encrypt)

The server supports HTTPS natively — no reverse proxy required. It listens on 443 (HTTPS) and 80 (HTTP → HTTPS redirect).

**1. Obtain a certificate:**
```bash
sudo certbot certonly --standalone -d your-domain.com
```

**2. Set environment variables:**
```bash
SSL_KEY=/etc/letsencrypt/live/your-domain.com/privkey.pem
SSL_CERT=/etc/letsencrypt/live/your-domain.com/fullchain.pem
PORT=443
```

**3. Auto-renew:** `renew-cert.sh` (project root) stops the app to free port 80, runs certbot, and restarts. Add it to cron:

```bash
# /etc/cron.d/cert-renewal
0 3 1 * * root /path/to/rpg-play/renew-cert.sh >> /var/log/cert-renewal.log 2>&1
```

---

## Desktop Client (Windows)

The desktop app is a client, not a second server — it connects to a running RPG Play
server. Build it separately from `Desktop/`.

```bash
cd Desktop
npm install
npm run build
```

If `npm install` finishes without a `node_modules/electron/dist/` folder, run the
binary download directly: `node node_modules/electron/install.js`.

Artifacts land in `Desktop/dist/`:

| File | What it is |
|---|---|
| `RPG Table Setup <version>.exe` | Installer — choose the folder, desktop + Start Menu shortcuts, uninstaller |
| `RPG-Table-<version>-portable.exe` | Single self-contained file, no install |
| `win-unpacked/RPG Table.exe` | Raw unpacked build, for a quick test without packaging |

Both installers are x64 and self-contained: the target machine needs no Node and no
Electron. Other commands:

```bash
npm start        # run from source
npm run dev      # run from source with DevTools open
npm run pack     # win-unpacked/ only — much faster than a full build
```

**Version and icon:** bump `version` in `Desktop/package.json` (it appears in the
filenames, the installer and Help → About); replace `Desktop/assets/icon.png` to
change the icon — electron-builder converts it to a Windows `.ico`, so keep it at
least 256×256.

**Code signing:** builds are unsigned, so Windows SmartScreen warns on first run of
the installer (*More info → Run anyway*). Removing that needs a code-signing
certificate configured via `win.certificateFile` in the build config.

**Building from a VS Code terminal:** prefix with `env -u ELECTRON_RUN_AS_NODE`.
VS Code exports `ELECTRON_RUN_AS_NODE=1`, which makes any Electron binary boot as
plain Node and crash. A normal PowerShell window is unaffected.

---

## Android App

The Android app is a client too: it opens pages of a running RPG Play server. Build it from
`Android/`; everything builds inside Docker, so nothing is installed on the machine.

```bash
cd Android
./make-keystore.sh   # once: the signing key (keystore/ + keystore.properties, outside git)
echo 'defaultServer=https://your.server' > server.properties   # once: the default server, outside git
./build.sh           # -> dist/rpg-console.apk + dist/rpg-console.json
```

Without `server.properties` the app has no default and asks for the server address on first
start.

The first build makes the `rpg-console-android:1` tools image (JDK 17, Android SDK 34,
Gradle 8.7; about 2 GB).

**Publishing a new version:** raise `versionCode` (and `versionName`) in
`Android/app/build.gradle.kts`, run `./build.sh`, and upload both files from `Android/dist/`
to `public/downloads/` on the server. No restart is needed: installed apps find the update
on their next start.

**Keep the signing key.** Android only installs an update signed with the same key as the
installed app. Copy `Android/keystore/`, `Android/keystore.properties` and
`Android/server.properties` to every machine that builds the app, and keep a backup.

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `MASTER_PASSWORD` | Yes | — | Super-admin password: unlocks any campaign, required to create/delete campaigns, seeds the first campaign’s DM password on migration. Per-campaign DM passwords live in `campaigns.db` |
| `PORT` | No | `3000` | Port the server listens on (use `443` for HTTPS) |
| `SSL_KEY` | No | — | Path to TLS private key (enables HTTPS) |
| `SSL_CERT` | No | — | Path to TLS certificate chain (enables HTTPS) |
| `HOST_PORT` | Docker only | `3000` | Port exposed on the host machine |
| `WS_URL` | No | auto | Override WebSocket URL (e.g. `wss://your-domain.com/ws`) |
| `CAMPAIGNS_DB` | No | `Application/campaigns.db` | Override the campaign registry file |
| `CAMPAIGN_DATA_DIR` | No | `Application/data/campaigns` | Override where per-campaign databases live |
| `TRUST_PROXY` | No | off | Read the client IP from `X-Forwarded-For`. **Only enable behind a real reverse proxy** — with it on and no proxy, a client can forge the header and walk around the login lockout |
| `HOST` | No | all interfaces | Address to listen on. Behind a reverse proxy on the same machine set `127.0.0.1`, so the app is reachable only through the proxy and `X-Forwarded-For` cannot be forged by going round it. Leave unset in Docker |
| `TELEMETRY` | No | on | `off` stops the daily install report — see [Install reporting](#install-reporting) |
| `TELEMETRY_URL` | No | `https://dnd.kimse.me` | Where install reports go |
| `BOOK_DATA_URL` | No | — | Where **Import from books** (spells, monsters, items) reads its data: a folder in the 5etools layout (`spells/`, `bestiary/`, `items.json`, `books.json`). Unset, the import screens say book import is not set up. Use only data you have the right to use |
| `BOOK_UA_URL` | No | — | Where the spell library's **Import from books** also reads Unearthed Arcana playtest documents: a folder in the 5etools homebrew layout (`_generated/index-*.json` plus one JSON file per document). Unset, no playtest documents are offered. Use only data you have the right to use |
| `LOCAL_CONTENT_DIR` | No | — | A folder with this server's own setting content, kept out of the repository — see [Local content](#local-content) |

### Local content

The code ships SRD-only defaults: a calendar with generic month and festival names, the
SRD's summon spells, and the SRD classes for character import. A server can add its own
setting through a folder named by `LOCAL_CONTENT_DIR` (`Application/local-content/` is
git-ignored for this):

| File | What it sets |
|---|---|
| `calendar.json` | Month, festival and year names, the week name and the era after a year (`"eraSuffix": "DR"`). Festival **keys** must stay as they are: saved dates refer to them |
| `summons.json` | Summon spells beyond the SRD — `{ "spells": { "summon critter": { "names": ["Critter Spirit"] } } }`, or `types` with `maxCr` (a number, or `{ "spellLevelPlus": 1 }`) — and `addCreatures` for spells already known |
| `classes.json` | Classes beyond the SRD for XML character import: `{ "Tinker": { "saves": ["con","int"], "hitDie": "d8", "spellAbility": "Intelligence" } }` |

The server reads the folder once at start-up; restart it after a change. A missing file
means the default, and one that cannot be parsed is logged and skipped.

### Install reporting

RPG Table is licensed under the Business Source License (see `LICENSE`): free for
non-commercial use, while commercial or hosted-for-others use needs a separate licence.
To know where it runs, each install sends a small anonymous report to
`https://dnd.kimse.me`. The server announces this in its startup log.

**A server** reports a minute after it starts and then once a day:

| Field | What it is |
|---|---|
| `installId` | A random id made on first start and kept in `campaigns.db` |
| `version` | The release number (`FRONTEND_VERSION`) |
| `node`, `platform` | Node.js version, operating system and CPU architecture |
| `campaigns`, `characters` | How many exist — counts only |
| `activeUsers7d` | How many accounts logged in during the last 7 days — a count only |
| `hosts` | Up to five host names this server was reached by (e.g. `rpg.example.com`) |

**The desktop client** reports at launch, at most once a day: a random install id, the
app version, operating system and the host name of the server it is set up for.

Nothing else is sent: no names, passwords, chat, characters' contents or files. The
receiving server also sees the address the report came from.

**To turn it off:** set `TELEMETRY=off` in `Application/.env` and restart. In the
desktop client, untick **Send an anonymous install report** in Settings.

---

## Tech Stack

- **Backend:** Node.js (ES modules), Express — split into 22 semantic route modules under `server/routes/`, with a lean `server.js` entry point; responses are gzip-compressed (live event streams excepted)
- **Database:** SQLite (`better-sqlite3`). One cross-tenant registry (`campaigns.db`) plus four SQLite files per campaign under `data/campaigns/<id>/`
- **Real-time:** WebSocket (`ws`), with a Server-Sent Events endpoint kept alongside it
- **Frontend:** Vanilla JS, HTML, CSS — no build step, no framework, no bundler. The character sheet is 17 modules under `js/index/`, the table is 19 under `js/table/`, with shared helpers in `js/lib/`
- **Dice:** 3D CSS dice (icosahedron d20, pentagonal-trapezohedron d10) driven by a shared `dice-engine.js`
- **Image processing:** `sharp` — each upload generates `_thumb.webp` (80×80 crop) and `_medium.webp` (max 500 px); maps excluded
- **PWA:** Service Worker (`sw.js`) — network-first for HTML, cache-first for versioned static assets
- **Android app:** Kotlin, plain Android `Activity` + `WebView` (one dependency: `androidx.webkit`), minSdk 30 / target 34; built in Docker with Gradle 8.7, self-updating through Android's `PackageInstaller`
- **Tests:** 1856 Vitest tests across 73 files (unit + API) covering the sheet, table, dice fairness, login security, per-route login rules, escaping of user text in the page renderers, and routes
- **Security:** in-house, no new dependencies — maths captcha (`lib/captcha.js`, rendered by `sharp`), opaque session tokens stored as SHA-256 (`lib/sessions.js`), failed-login lockout (`lib/login-guard.js`), async scrypt (`lib/passwords.js`), response headers and caller-dependent body limits (`lib/security-middleware.js`)
- **SSL:** Node.js native `https` with Let's Encrypt certificates

### Frontend cache-busting

Release history lives in **[CHANGELOG.md](CHANGELOG.md)**, numbered by the same
`FRONTEND_VERSION` described here.

Static JS/CSS is served `immutable` and cached by URL forever; the server injects `?v=N` into every `src`/`href` at request time. On any frontend change, bump **both** `FRONTEND_VERSION` in `server.js` and the `CACHE` version in `public/sw.js` together so the URLs change and clients fetch the new files. HTML is served `no-store`, so it always carries the current version.

---

## Project Structure

High-level layout — see **[structure.md](structure.md)** for the complete, annotated file tree.

```
char_sheet/
├── Application/            # The web app
│   ├── server.js           #   Express entry point — loads route modules + shared context
│   ├── server/routes/      #   22 Express route modules
│   ├── lib/                #   Campaign scoping, auth, sessions, captcha, lockout, hardening, upload paths, live-event audience
│   ├── db/                 #   SQLite layers (campaignsdb, campaign-store, localdb, mediadb, storiesdb)
│   ├── tests/              #   73 Vitest unit + API suites (1856 tests)
│   └── public/             #   Served frontend
│       ├── *.html          #     Page entry points (campaigns, index, table, dm, treasury, events, …)
│       ├── js/index/       #     17 character-sheet modules
│       ├── js/table/       #     19 virtual-table modules
│       ├── js/lib/         #     Shared utilities (dice engine, chat render, calendar, …)
│       ├── console/        #     Two-screen console: launcher, map screen, info panel
│       ├── js/console/     #     Console scripts (login, gamepad, info panel modules)
│       ├── css/  img/      #     Styles and static images
│       ├── sw.js           #     Service worker (PWA cache)
│       └── uploads/  story-images/   #   Runtime user uploads
├── Android/               # Android console app: both console screens from one icon (Kotlin, WebView)
│   ├── app/src/main/       #   Activities, controller, updater, manifest
│   ├── docker/  build.sh   #   Builds the APK in Docker
│   └── make-keystore.sh    #   The signing key, once
├── Desktop/               # Electron desktop client (thin client over the web app)
│   ├── src/main/           #   Main process — windows, menu, tray, hotkeys, certs, downloads
│   ├── src/preload/        #   Preloads — cross-window session mirror + settings bridge
│   ├── src/renderer/       #   Its own pages — first-run setup, settings, offline screen
│   └── assets/             #   App and tray icons
├── goals/ tools/ context/ args/ hardprompts/   # GOTCHA framework layers (see CLAUDE.md)
├── memory/  data/          # Persistent cross-session memory (Application/data/ holds campaign DBs)
├── docker-compose.yml  Dockerfile.dev  docker-*.sh   # Docker deployment
├── renew-cert.sh          # Let's Encrypt renewal (PM2-aware)
└── CLAUDE.md  README.md  FEATURES.md  DOCKER.md  structure.md
```

📁 **Full file listing:** [structure.md](structure.md)

---

## License

RPG Play is licensed under the Business Source License 1.1 — see [LICENSE](LICENSE). The
fonts, the 3D CSS dice and the npm packages are the work of others and keep their own
licenses; they are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

This work includes material from the System Reference Document 5.1 ("SRD 5.1") and the
System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC, available at
https://www.dndbeyond.com/srd. The SRD 5.1 and SRD 5.2 are licensed under the Creative
Commons Attribution 4.0 International License, available at
https://creativecommons.org/licenses/by/4.0/legalcode.

RPG Play is not affiliated with, endorsed, sponsored or approved by Wizards of the Coast.
Dungeons & Dragons, D&D and D&D Beyond are trademarks of Wizards of the Coast LLC, named
here only to describe compatibility.

## Troubleshooting

**Port already in use (Docker)**
```bash
HOST_PORT=3001   # change in .env
docker-compose up -d
```

**Container won't start**
```bash
docker-compose logs
docker-compose down -v
docker-compose build --no-cache && docker-compose up -d
```

**Reset all data (start fresh)**
```bash
docker-compose down
rm Application/*.db
docker-compose up -d
```

**Frontend won't update on mobile**
Bump `FRONTEND_VERSION` (`server.js`) and the `sw.js` `CACHE` together, redeploy, then on the device clear site data / reinstall the PWA once to drop the old service worker.

**Windows — Docker file sharing issues**
Docker Desktop → Settings → Resources → File Sharing → enable your drive.
