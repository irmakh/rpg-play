# Changelog

All notable changes to RPG Play.

## How releases are numbered

This project has no semantic version. The release marker is **`FRONTEND_VERSION`** in
`Application/server.js`, which the server injects as `?v=N` into every `src` and `href`
at request time, and which must always equal the `CACHE` version in
`Application/public/sw.js`. Bumping the pair is what actually delivers a change to a
browser, so a bump *is* a release, and each heading below is the version a user ends up
running.

Frontend versioning arrived at **v29** (2026-05-17). Everything before that is grouped
under [Before frontend versioning](#before-frontend-versioning--2026-04-04--2026-05-14).
Some entries below cover a range of versions: incremental bumps made while one feature
was being finished are folded into the release they belong to.

Backend-only work that shipped without a frontend bump is listed under the release it
went out with, marked *(no frontend bump)*.

---

## [423] — 2026-12-15 — YouTube music, a queue, and songs from the players

- **YouTube links in playlists.** In the Music Library, **+ YouTube** adds a link as a track. It plays in YouTube's own
  player for everyone at the table, and the DM's controls and scenes work on it as on an uploaded track. Each device
  taps **Tap to turn on music** once. A video that other sites may not play is refused when it is added.
- **One small music player that floats.** It takes the place of the bar at the top of the table, for uploaded tracks too,
  and shows on every page while a video plays. Drag it by its title line to where it is not in the way; each device
  remembers the place. It has the position, the volume of this device and, for the DM, pause, stop and next for everyone.
  The DM can also tap the video to pause it for everyone.
- **A queue.** **+ Queue** on a track in the music window plays it after the current one, and **Up next** there is the
  list: reorder, remove, clear, or add a YouTube link. After the queue the playlist goes on.
- **A finished track is followed by the next one.** With **No Loop** the music used to stop after one track; now it
  plays to the end of the playlist.
- **Players can send a song.** They send a YouTube link from the table, the music player or their sheet. The DM gets a
  notification and picks **Play now**, **Queue** or **No**; nothing plays before that.

---

## [419] — 2026-12-14 — DM notes are easier to read

- **A DM note on the map opens as large as its text needs.** It used to be a small box
  that showed about ten lines. Now a long note gets a wider and taller window with bigger
  text, and a short one stays small. It takes less than half the width of the screen,
  always stays inside it, and opens beside the pin. Only very long notes still scroll,
  and Edit and Delete stay in view.
- **The note editor grows with the text** too, and is wider for a long note.

---

## Server update — 2026-12-14 — Map pictures stay, monster import returns ids *(no frontend bump)*

- **Map pictures no longer disappear.** Only the 50 newest chat pictures and sounds are
  kept, but the maps' pictures were counted with them, so a chat upload past the limit
  could take the picture off a prepared map or the table. Now only chat media counts, and
  only chat media is removed.
- New tool `tools/maps/relink_map_pictures.py` gives a prepared map its picture back when
  the file is still on disk. It only reports unless run with `--apply`.
- `POST /api/monsters/import` also answers with `ids`, the new monsters' ids in the order
  they were sent.

---

## [418] — 2026-12-12 — Shop, treasury, music and checks on what the server stores

- **Buying keeps your coins as they are.** You pay with your smallest coins first, and
  change comes back in gold, silver and copper. Your whole purse used to be swapped for
  the largest coins after every purchase: 500 gp minus 2 gp became 49 pp and 8 gp.
- **The shop cannot sell more than it has.** The same item on two lines of a cart is
  counted together against the stock.
- **No item can have a negative price.** A price below zero is saved as free, and stock
  below zero means unlimited.
- **Weapons keep all their properties.** The three-property limit is gone from the
  treasury, the merchant page and the sheet's item editor, and from book imports, so a
  heavy crossbow keeps Two-Handed.
- **Music volume 0 is silent.** Dragging the shared volume to 0 used to set it to full.
- **The "went to someone else" loot notice has a proper title.**
- *(no frontend bump)* A restore now takes sound files up to 256 MB, above the 250 MB
  upload limit; larger ones were skipped.
- *(no frontend bump)* The server refuses values that make no sense: an initiative roll
  that is not a whole number, a blank token or initiative name, broken condition data, a
  date outside 12 months of 30 days, and a dice roll whose numbers are not numbers (a
  missing total is worked out). Token HP stays at or below its maximum. A character sheet
  sent as anything but a sheet is refused, and a numeric character name no longer fails.
- *(no frontend bump)* **A hidden NPC stays hidden.** Changing its sheet, rolling its
  initiative or starting its turn sent its token to every player. Players are also no
  longer listed the initiative entry of a creature whose token is hidden.
- *(no frontend bump)* **Picking a summoned creature needs the spell to have been cast**,
  at the level it was cast. One cast gives one pick; the DM can still add one directly.

## [417] — 2026-12-12 — Character sheet: saves, live updates, derived values, delete, XML

- **No edit is lost when the DM opens another character.** A change still waiting to be
  saved is saved first; if that save fails, the sheet stays where it is. Closing the page
  saves it too.
- **Changes made by others while the sheet was saving now arrive.** They used to be
  dropped for about a second and a half, so an item the DM gave could go missing and be
  saved over.
- **The DM's view of a password-protected character updates live**, and such a character
  can be used as an NPC template.
- **Passive Perception counts Expertise** (Perception +9 gives 19, not 16), on the sheet
  and on the server.
- **Speed:** a base speed of 0 stays 0 instead of becoming 30. A total below 0 counts as 0
  everywhere, on the sheet and on the token.
- **A blank Max HP no longer sets the token to 0/0.**
- **Deleting a character takes its tokens, companions, initiative entries and pictures
  with it, and can be undone for 10 minutes.** A delete the server refuses no longer
  clears the sheet as if it had worked.
- **XML export keeps the whole character**: companions, Warlock pact slots, sorcery
  points, Innate Sorcery, Metamagic choices, item pictures, the unidentified mark and the
  link between a weapon and its attack row. Older files still import as before.

## [416] — 2026-12-12 — Combat turns, concentration and monster names

- **Removing the creature whose turn it is starts the next turn properly.** Deleting its
  token or its initiative entry now does what Next does: the next creature gets its
  action, bonus action, reaction and movement back, its condition timers are checked, and
  its player gets the "your turn" notice.
- **Starting combat clears movement made before the fight.**
- **Quickened Spell uses the Bonus Action**, as its chat card says, not the Action.
  The Cast a Spell pop-up warns about the right one too.
- **Concentration:**
  - dropping to 0 HP now says that concentration ended;
  - setting temporary HP by hand (clearing what has run out) no longer asks for a save;
  - the save DC stops at 30;
  - with dice set to Ask, the save asks for advantage or disadvantage like other rolls.
- **Renaming a token renames its initiative entry too.**
- **Players never see part of a monster's real name.** A monster with no identifier shows
  as "Creature 1", "Creature 2" and so on, instead of the last word of its name
  ("Dragon"). The real name no longer reaches a player's browser at all.

## [415] — 2026-12-12 — Attack ranges, doubled monster names, console map screen

- **Attack ranges are right on the Actions tab.** A spell attack such as Fire Bolt shows its
  own range (120 ft.) instead of 5 ft. A bow or crossbow shows its distance (Longbow
  150/600 ft.), and a dagger or spear shows "5 ft. or 20/60 ft.". The range comes from the
  row's notes, a spell of the same name, or the standard weapon list.
- **A monster's name no longer repeats its identifier.** "Captain Rhessa Vorn" with the
  identifier "Vorn" stays "Captain Rhessa Vorn", on the table and in Map Prep. Names already
  saved as "… Vorn Vorn" on the map, in initiative and on prepared maps are put right
  when the campaign opens.
- **The console map screen loads with map items and drawings on it.** A visible door or
  other map item stopped the screen before tokens, drawings and live updates appeared, and
  lines, circles and areas never showed. Rolls and music on that screen no longer fail
  either.

## [414] — 2026-12-12 — DM page as a session overview, one Menu on phones

- **The DM page starts with what needs you**: the running combat and whose turn it is, the
  party with hit points, AC, conditions and concentration, and the loot requests with Give
  and Decline. It follows changes at the table by itself. On the map a token's hit points
  count, otherwise the sheet's.
- **Setup of a new campaign is one line** with the next step, under the requests.
- **One Menu button on phones** replaces the strip of links you scrolled sideways. It names the
  page you are on and opens Search and every page in three groups: At the table, Prepare and
  Campaign.
- **The bar on a computer** keeps its place, in the same grouped order, and now has Music.
  Scenes and Stories have a tile on the DM page too.
- **My Monsters has filters** for challenge rating, type and size, offering only what your
  library holds.

## [413] — 2026-12-12 — Monster attacks in plain text can be rolled

- **Monster attacks written as plain text can be rolled**: "Melee Attack Roll: +4 … Hit: 5
  (1d6 + 2) Bludgeoning damage" now gets Hit and Damage buttons, on the console too. Breath
  weapons and other effects with a saving throw get a Damage button beside Use. Extra damage
  described in a later sentence ("If it charged, … takes an extra 5 (2d4)") is no longer
  added to every roll.

## [412] — 2026-12-12 — Table: a Details panel where things have a place

- **Named buttons down the side** of the Details panel: Attack, Spells, Rolls, Items,
  Features, Handouts and, for the DM, Token. One section shows at a time, and the panel
  stays on your section when you pick another token.
- **Hit points, conditions and turn marks stay on top** whichever section is open. Conditions
  are small labels with their rounds and an ✕ to end them; "+ Condition" opens the full list.
- **One number box for hit points** with Damage, Heal and Temp. Typing -7, +5 or 20 and Enter
  works as before, and the line under the box says what Enter will do.
- **Token** holds what the DM changes about the token itself: visible or hidden, the name on
  the map, picture, who controls it (saved when picked), initiative, stat block, remove.
- **Monsters and companions use the same layout**: Attack has every action with its Hit and
  Damage buttons; spells, rolls and traits have their own buttons.
- The popped-out window and the phone have the same sections. The panel is at least 280 pixels
  wide.

## [411] — 2026-12-12 — Character sheet: phone screen, slots, items

- **More room on the phone sheet**: one slim bar on top and a compact hit point strip with
  large Damage and Heal buttons and your portrait. The sheet now has about 70% of the
  screen when it opens, up from 36%. The computer layout is the same.
- **Chat is a page of the phone's bottom bar**, full screen and with a count of unread
  messages. Initiative, the Table, Search and Settings are under More.
- **Spell slots are dots**: tap a full one to spend it, an empty one to get it back. Only the
  levels you have show, and a Warlock's pact slots too. "Edit slots" brings the numbers back.
  A slot spent on the map empties its dot at once.
- **Items**: search and "Add item" on top, then Equipped and Carried. Give stays on the row;
  Send to chat, Edit and Delete are in its "⋯" menu, and Delete now asks first.

## [410] — 2026-12-12 — Easier to read, tap and reach

- **Larger small print**: nothing in the app is under 12 pixels any more, and the labels and
  values read in play are 13. The text size setting still works on top. Names on the map
  are unchanged.
- **Tick boxes** are at least 24 pixels. On a phone the whole line ticks the box, including
  the skill and saving throw names.
- **Keyboard and screen readers**: every field has a name, and Tab reaches initiative rows,
  spells, calendar days, skill rolls and everything else that reacts to a click. Enter or
  Space does what a click does.
- **The app's own pop-ups** replace the browser's on every page. The questions are the same,
  and the buttons say what they do. A question asked from a popped-out window opens in that
  window. Importing a character that already exists now offers "Update it" or "Create a
  copy", and closing the question stops the import.
- Fixed: the console map screen stopped partway through loading.

## [409] — 2026-12-12 — More room and fewer steps in combat

- **Chat on the right** (computer): chat sits under Details, so the map keeps its full
  height. Drag the line between them to share the space. Selecting or deselecting a token
  never opens or closes the chat. With no token selected, Details is one bar and the chat
  takes the column; with both closed, a thin strip has a button for each and counts new
  messages. View has "Chat at the bottom" for the old place, which windows under 1000 pixels
  wide also use.
- **Details panel** order is now this turn, HP, temporary HP, conditions. Active conditions
  show by full name with rounds left and a ✕ to remove them. "Add condition" opens the full
  list. Short codes stay on the map.
- **Table toolbar**: Music, Handouts, Waiting, Scenes, Search and Dice show their names when
  there is room.
- The popped-out Details window shows the HP row, conditions and turn marks with their proper
  styling.

## [408] — 2026-12-12 — Nothing cut off or hidden

- **Initiative list**: names are no longer cut off. "On deck" and the A · BA · R marks moved
  to the second line, and the list uses the whole height of the panel. The red ✕ shows when
  you point at a row, or on the selected row on a touch screen.
- **Damage and Heal** in the Details panel have their own row, in full words.
- **The map on a phone** opens on your own token. For the DM it opens on the token whose
  turn it is.
- **Character sheet**: closed Initiative and Chat are two small buttons in the corner and no
  longer cover the Cast, edit and delete buttons.
- **Temporary hit points** on the sheet show beside the total ("31 of 44 +5 temp"), the same
  as on the table, instead of being added into it.
- **DM menu bar**: the Search button always stays in view.
- **One name per page** everywhere: Table, Calendar, Map Prep, Characters, Waiting Screens
  and Music Library. "Loots" on the sheet is now "Loot".

## [407] — 2026-12-11 — Feature names instead of book codes in book text

- Book text that points at a class or subclass feature now shows the feature's name. It used
  to show the book code instead, for example "When you use XPHB" where it should say
  "When you use Innate Sorcery". This affects feature cards, spell text and imported items.

## [406] — 2026-12-11 — End Innate Sorcery early, anywhere

- **Innate Sorcery** can be ended before its minute is up from every screen, at no cost: the
  Cast a Spell window (sheet, map screen and console) has an **End Innate Sorcery** button
  while it is active.
- The character panel on the **map screen** and the console's sheet show an **Innate** row
  under Sorcery Points: uses left, or rounds left while active, with **Start** (Bonus Action)
  and **End** buttons for the player and the DM.
- A rest from the map screen's panel ends Innate Sorcery and, after a long rest, shows its uses
  back at once.

## [405] — 2026-12-11 — Innate Sorcery

- A **Sorcerer** can start **Innate Sorcery** from the Cast a Spell window (sheet, map screen
  and console): tick *Start Innate Sorcery* and it starts with the spell, taking the Bonus
  Action. The Sorcery Points card on the sheet also has **Start** and **End** buttons, and shows
  uses left and rounds left.
- While it is active, Sorcerer spells get **+1 to the spell save DC** and **advantage on spell
  attacks**. The cast window shows both, the spell card in chat says Innate Sorcery, and its
  Attack button rolls with advantage. Spells from another class, a feat, species or item get
  nothing.
- The game remembers it: **2 uses**, back on a Long Rest. From Sorcerer level 7 (Sorcery
  Incarnate), 2 sorcery points start it when no use is left. It lasts **10 rounds**, counted at the
  start of the Sorcerer's turns in combat, and ends when combat ends, on any rest, or with End.

## [404] — 2026-12-11 — Alert counts toward initiative

- The **Alert** feat now adds to **Initiative** by itself when the sheet lists it in Feats,
  Features or Traits ("Alert", "Alert (Origin)"): your Proficiency Bonus, as in the 2024 rules,
  or +5 when the line says 2014, PHB or +5. Hovering over Initiative shows what it includes. The
  saved value updates too, so the map screen, console and initiative tracker roll with it.

## [403] — 2026-12-11 — Metamagic from Features; players add mundane items from books

- **Players can add mundane items from the books** your DM imported: in **+ Add Item / Armor**,
  **From book…** searches the campaign's mundane items (rope, a longsword, chain mail, tools)
  and fills in the form: type, armour AC, weapon damage and properties, value and description.
  Change anything, then Save. Magic items never show there; they still come from the DM.
- A **Sorcerer** whose **Features** or **Feats** name Metamagic options now knows them without
  ticking anything: "Metamagic: Quickened, Twinned", "Metamagic Adept (Distant, Heightened)" or
  "Careful Spell" on its own line. The **Metamagic you know** boxes tick themselves and lock;
  taking a name out of the text unticks the box again. The Cast a Spell window offers them on
  the sheet, the map screen and the console alike.

## [402] — 2026-12-11 — Every playtest version, release dates, and everyday gear

- **Import from books** (spells, class features & feats, 3rd Party monsters, 3rd Party
  items) now shows each book's **release date**.
- **Unearthed Arcana:** newer versions of a playtest were missing from the list (for
  example *Villainous Options 2*, *Villainous Options Update*, *Forgotten Realms
  Subclasses*, *Apocalyptic Subclasses*). Every 2024-rules playtest document now shows,
  dated. One that holds nothing for that screen is greyed out and says what it does
  hold, e.g. "No spells in it: holds subclasses, feats".
- **3rd Party monsters** and **3rd Party items** can now import playtest documents too,
  e.g. the creatures in *Psion Update* or the items in *The Artificer*.
- **3rd Party items** now bring in **mundane items** as well as magic ones: weapons,
  armour, adventuring gear, tools, trade goods. They show as rarity **mundane**, with
  their own entry in the rarity filter. Each book shows how many of its items are magic.
  Books imported before this release held only their magic items: import them again to
  add the rest. Homebrew uploads keep their mundane items too.

## [401] — 2026-12-08 — End turn no longer covers the tools

- The **Your turn** banner on the map screen could sit on top of the toolbar, hiding
  **Move** and the other tools until the turn ended. It now always stays below the
  toolbar, and moves with the map when the toolbar hides, shows or changes size, or the
  map appears after a waiting screen.

## [400] — 2026-12-08 — Class features, feats and species traits you can read

- **Class Features**, **Feats** and **Species Traits** on the sheet page show each name
  as a chip instead of plain text. Tap a chip to read the feature in the same card that
  spells use. **Edit** in the card's title switches back to the text box; an empty card
  opens on the text box.
- The table screen's character panel has a new **Features** tab, and the console has a
  **Features** pane next to Spells, both with the same chips. In a popped-out character
  panel the card opens in that window.
- The DM imports the text on the Spells page: **Class features & feats** picks books
  (Unearthed Arcana playtest documents too, when the server offers them). It imports
  class and subclass features, feats, fighting styles and invocations, and species
  traits. Sheets keep their own text; a name is matched to the character's class,
  subclass and species, and the 2024 version wins when both editions have it.
- Feats text is read the way the Character Creator reads it. `Alert (Background)` is
  Alert, and a homemade feat written `Name*homemade` with its description between dashed
  lines opens that description. The Character Creator's `Species traits: A, B, C` line
  gives one chip per trait.
- *(no frontend bump)* Fix: a player's **Features** tab on the table screen (and the
  console's Features pane) said there were no features. The player's copy of the sheet
  left out the Class Features, Feats, Species Traits and species fields; it now includes
  them. Only the DM's view showed them before.

## [399] — 2026-12-07 — Legendary actions

- In combat a monster with legendary actions shows them as **LA ●●●** next to its
  action pips, in the token panel and on its hover card, and as **LA 2/3** in the
  initiative list. How many it has comes from its stat block (3 when it does not say).
- The **Use** button on a legendary action spends what it costs ("Wing Attack (Costs
  2 Actions)" takes two). When not enough are left the table asks "…anyway?" first.
- They come back when the monster's own turn starts, as the rules say. The DM can also
  click a dot to spend or give one back by hand.

## [398] — 2026-12-07 — Notifications close sooner

- Pop-up notifications (rolls, chat, your turn, conditions ending…) now close after
  **10 seconds** instead of 30, so they no longer pile up on screen.
- One you are pointing at stays until you move away, then closes a moment later.
- **Undo** notices are unchanged: they stay until you use or close them.

## [396–397] — 2026-12-07 — A "Your turn" banner that stays out of the way

- The banner no longer sits on top of everything. Dialogs, menus, side panels and (on
  phones) every sheet now open over it, not under it. The same goes for the condition
  and concentration prompts.
- On the table it moves from the middle of the map to the map's **top-left corner**.
- It arrives open and **folds to a small "Your turn · End turn" pill** a few seconds
  later, as soon as you click the map, or with its **−** button. Click the pill to open
  it again. End turn works either way.
- Conditions are now one line of chips (**PSN 2**, **PRN**). Tap one to see its
  reminder in a small pop-up, instead of a list that made the banner tall.
- On phones the bar is slimmer and folds to a pill on the left above the tab bar.
- "You're on deck" shows for five seconds, then goes away.
- The character sheet's banner folds the same way and no longer covers its dialogs.
- New in **Preferences**: **Select the token whose turn it is** (off by default, per
  device). When the turn moves on, its token is selected and shown in the right panel;
  click any other token to look at it instead. The DM follows every token, a player only
  their own. Skipped while the DM has several tokens selected.

## [395] — 2026-12-06 — Action, bonus action and reaction each turn

- In combat every token keeps track of its **action**, **bonus action** and **reaction**
  for the turn, shown as **A · BA · R** on the "Your turn" banner, in the token panel
  (under the HP), on the token's hover card and next to each name in the initiative
  list. They come back when that token's turn starts, and are cleared for everyone
  when combat starts or ends.
- They are spent as you play: **casting a spell** uses its casting time (action, bonus
  action or reaction), **attacking** uses the action, a **custom action** or a monster's
  **Use** button uses what it is filed under. Off your turn, a spell or an attack uses
  the reaction (an opportunity attack, a readied spell).
- **One spell slot per turn** (2024 rules): after a slot spell, the turn shows "slot",
  and the Cast a Spell window warns before a second one. Cantrips and a spell's own
  free uses are never limited. Rituals use nothing.
- Nothing is ever blocked: an action already used makes the table ask "…anyway?"
  first. Attacks never ask, since Extra Attack and Multiattack make several in one
  action.
- **Extra actions:** the **+** beside the pips gives the token another action for this
  turn (Action Surge, Haste…), shown as a second **A**; **−** takes it back. It goes
  when the token's next turn starts. Extra Attack needs nothing: it is still one action.
- The token's player, or the DM for any token, can tick the pips by hand for
  everything else (Dash, Help, Shove…). Players see the pips of every token whose HP
  they can see.
- Fixed: with the dice set to **Ask**, the DM's **Roll initiative** in the token panel
  rolled two dice as if with advantage (and kept the first). It now asks Normal,
  Advantage or Disadvantage like every other roll.

## [394] — 2026-12-06 — Quieter token names

- Token names on the table are faded, so the map reads first. The selected token, the
  token whose turn it is and the token you point at show their name at full strength.
  Applies in every Names mode.

## [393] — 2026-12-06 — Token names make room on a crowded map

- On the table, a token's name no longer covers the token in the square below it. When
  there is no room, the name shrinks to one line no wider than its token (with **+N**
  for the player and conditions it leaves out), moves above or beside the token, or
  hides and leaves only the HP bar.
- The selected token, the token whose turn it is and the token you point at always
  show their name in full, on top.
- A short name gets a short label instead of a fixed wide box.
- New **Names** button in the map's zoom box: **Auto** (the above), **All** (every
  name in full, as before) or **Hover** (names only for the token you point at, the
  selected one and whose turn it is). Remembered on each device; phones always use Auto.
- Players' names never make room for monsters hidden under fog, so they give nothing away.

## [392] — 2026-12-06 — Unearthed Arcana in the spell library

- The Spells page's **From books…** window also lists **Unearthed Arcana (playtest)**
  documents after the books, with a note that playtest material may change or never be
  printed. Only 2024-rules playtests that came out after the 2024 Player's Handbook and
  contain spells are offered.
- A playtest document imports, re-imports and is removed exactly like a book; its spells
  keep the class lists they name themselves.
- **All** ticks only the books: a playtest document is always ticked on purpose.
- If the playtest documents cannot be read, the books still list and the window says so.
- *(no frontend bump)* New optional `.env` setting `BOOK_UA_URL`: where the playtest
  documents are read from. Without it nothing changes.
## [390–391] — 2026-12-04 — Scenes on phones

- On a phone the table's **More** menu has **Scenes** in its DM section; the list opens
  across the bottom of the screen, with Next scene.
- Waiting screen is no longer in the phone's More menu (v391); the toolbar button and
  scenes still show one.

## [389] — 2026-12-04 — Scenes in backups

- The DM page's **Backup** has a new **Scenes** section, ticked by default, in both the
  records archive and Import. A scene only points at its map, playlist and waiting
  screen, so back those sections up with it.
- Restoring a scene whose id is already in the campaign keeps both: the one already
  here is renamed "… _old", like waiting screens and characters.

## [387–388] — 2026-12-04 — Scenes

Release E of the 2026-12-03 UX plan.

- A new **Scenes** page in the DM bar. A scene switches the table in one go: a prepared
  map, music (play a playlist from a chosen track, stop, or leave it) and a waiting
  screen (show one, then bring players back or keep it up; bring players back; or leave
  it). Each part can be left as it is.
- **Go** on a card switches: the waiting screen goes up first, so players never watch a
  half-loaded map; then the map, then the music; players come back last.
- Drag the cards to put scenes in playing order. The scene used last is marked NOW.
- On the table, the DM's new **Scenes** button lists them, with **Next scene**.
- A scene that loads a map onto a table with tokens or initiative asks first, like
  Prepare Map's "Load to table" does. Deleting a scene asks too, and can be undone.
- Prepare Map, Music and Waiting Screens buttons and scenes now run the same code.
- The DM bar's "Waiting screens" is now "Waiting", so the search box still fits at full width (v388).

## [384–386] — 2026-12-04 — Undo after deleting

Release D (part 2) of the 2026-12-03 UX plan.

- Deleting now shows **"Deleted … · Undo"**, and Undo puts it back exactly as it was
  (same id, so whatever pointed at it works again): calendar events and players'
  journal entries, loot items (one or many), shop items (one or many), monsters,
  initiative entries (DM page and table; the turn comes back too if nobody moved on),
  map notes (back in their place), library spells, waiting screens and prepared maps,
  and handouts (with who had them and what they rolled; v386).
- Every delete still asks "Are you sure?" first; Undo is a separate second chance.
  Removing a token from the table and dismissing a companion now ask too (v385).
- A deleted waiting screen's, prepared map's or handout's images are kept until the undo runs out,
  so they come back with it. Undoing a deleted waiting screen does not put the players
  back on it.
- Undo notices (here and everywhere else: gives, HP, conditions, tokens) **stay until
  you close them** with ✕; no more countdown bar. The server keeps an undo for 10
  minutes; after that it says it is too late.
- Selecting several shop items and deleting them is now one request with one Undo.

## [383] — 2026-12-03 — A timer on waiting screens

Release D (part 1) of the 2026-12-03 UX plan.

- **Show** on a waiting screen (Waiting Screens page and the table's picker) opens a
  menu: Show · Show for 5, 10, 15 or 30 min · Custom minutes.
- Players see **"Back in 4:32"** under the image, in the caption card (alone in the card
  when there is no caption). At zero it reads "Back any moment"; nothing happens until
  the DM brings them back.
- Every device counts down from the server's clock, so a phone whose clock is off still
  agrees with the DM.
- The DM's banner on the table shows the countdown with **+5 min** and **No timer**; the
  Waiting Screens page shows it in its banner and on the showing screen's card.

## [380–382] — 2026-12-03 — Tap a spell or item name to read it

Release C of the 2026-12-03 UX plan.

- **Spell names** in chat spell cards and monster stat blocks are underlined with dots;
  tap one for a card with its level, school, casting time, range, duration, components
  and description, from the campaign's spell library. The 🇹🇷 button translates it.
- **Item names** in monster stat blocks work the same way: the DM gets the treasury
  item, or the imported book item; a player only gets a card for an item they hold, and
  it shows no more than their sheet does (unidentified stays unidentified).
- **Send to chat** for a spell, item or companion now posts just its name; tap it for
  the card with what the old message showed (level, range, stats, attacks, notes).
  Everyone can open it, including players who don't hold the item and homebrew
  spells the library lacks. Actions still post the full card (v381–382).
- Translation leaves spell and item names as written, so a translated chat line can
  still be tapped (v381).
- On phones the card opens across the bottom of the screen. Close it with ✕, Escape, or
  a tap outside.

## [378–379] — 2026-12-03 — A tidier bell, and connection problems you can't miss

Release B of the 2026-12-03 UX plan.

- **Notification bell**: the number counts only important notifications (your turn,
  combat, loot and gifts, handouts, conditions, companions, calendar, weather, private
  messages, security). New rolls, table chat or music show a small grey dot instead.
- **Bell panel**: three tabs, *Important*, *Rolls & chat* and *All*. In *Rolls & chat*,
  runs of the same kind fold into one row ("12 rolls · Latest: …"); tap to see them all.
  Opening the bell marks rolls and chat read; they stay highlighted until it closes.
  Important ones stay unread until opened or *Mark all read*.
- **Connection bar**: after 2 seconds without a connection, a bar appears under the page
  header: amber "Reconnecting…", red "Offline. What you change now may not reach the
  others.", each with *Try now*; then green "Back online" for 3 seconds.
- *(server)* `GET /api/notifications` also returns `important` and `feed` unread
  counts, and always includes the latest important notifications even when newer rolls
  fill the list; new `POST /api/notifications/seen-feed`.

## [377] — 2026-12-03 — Your turn on phones, condition reminders, search on phones

Release A of the 2026-12-03 UX plan.

- **Your turn**: when your turn arrives the banner pulses, phones that support it
  vibrate (not iPhones), and a background tab's title flashes "⚔️ Your turn" until you
  come back. New Preferences switch: *Vibrate on my turn* (on by default).
- **Table on phones**: the "Your turn" banner is a full-width card above the tab bar with
  a big End turn button.
- **Condition reminders**: on the table, the banner lists the conditions on your token
  with rounds left and a one-line reminder of what each does; tap a line for the fuller
  text. The 🇹🇷 button translates them.
- **Search on phones**: the phone table header shows the search and Preferences buttons
  beside the bell; on DM pages the Search button stays pinned at the right of the DM bar.

## [376] — 2026-12-03 — DM notes on the map can be translated

- **Table**: the pop-up for a DM note on the map gets the 🇹🇷 translate button, like
  hidden-item descriptions already had.

## [375] — 2026-12-03 — Readable waiting-screen captions

- **Table, waiting screens**: the caption under a waiting screen is now light text on
  its own dark band in every display template; with a light template it was dark text
  on dark and could not be read. Line breaks in the caption are kept.
- **On phones** the caption sits right under the image as a card instead of at the
  bottom edge, where the floating map button covered it. A long caption scrolls.

## [373–374] — 2026-12-03 — Translate to Turkish

Turkish translation of game text, done by the browser on the reader's own computer.
Nothing is sent to a server and nothing is stored.

- **Preferences**: a new *Translate to Turkish 🇹🇷* switch, saved per device. It needs
  desktop Chrome or Edge; in other browsers it is greyed out. Switching it on starts
  Chrome's one-time download of the Turkish language model.
- **Flag button**: with the switch on, a small 🇹🇷 button appears on spell descriptions,
  monster traits and actions, item descriptions, handouts and adventure logs in the
  calendar. Tap it to translate that block, tap again for the English. A block stays
  translated when the page redraws it, until the page is refreshed.
- **Chat**: messages and roll notes are translated as they arrive; their flag button
  shows the English. Messages already written in Turkish are left alone.
- Names, numbers, dice (`2d6+3`) and abbreviations such as AC, HP and DC stay as they
  are, and so does everything you type.
- Line breaks, blank lines and indentation survive translation: text is translated a
  line at a time, so adventure logs and other multi-line text keep their layout.

## [372] — 2026-12-03 — Waiting screens page with many screens

- **Waiting Screens**: with many screens the cards no longer get squashed into thin
  strips; each card keeps its full image, name, caption and buttons, and the page
  scrolls instead.

## [371] — 2026-12-02 — Map list in alphabetical order

- **Prepare Map**: the map dropdown now lists maps alphabetically by name
  (ignoring case, with "Map 2" before "Map 10").

## [370] — 2026-12-02 — Book-imported spellcasters can cast

Fixes the missing **Cast a Spell** button for monsters imported from books.

- A monster whose spell lists are only written out in its Spellcasting text
  ("At will: …", "2/day each: …") now gets its spells read from that text, both
  for the Cast a Spell button on the table and for the server's cast check. This
  covers every book-imported spellcaster, such as Sammaster.

## [369] — 2026-11-21 — Table readable with light templates

Released 2026-11-21.

- **The map stays readable with a light colour template.** With Metallic Chic,
  Minimal Yet Warm or any of the other five light templates, character names
  under tokens, the minimap, the zoom bar, the tool hint and the "players are on
  a waiting screen" banner came out dark on dark. Everything on or over the map
  now keeps the dark colours, which read well over any map, while the side
  panels, chat and initiative still follow your template. Text size still
  follows the template everywhere.
- **Names under tokens are easier to read.** The strip behind a character's
  name, its controller and its conditions is darker, so it holds up on bright
  maps.
- **The DM's prepare-map screen gets the same fix.** Its map, zoom buttons,
  minimap and phone tool bar keep the dark colours under a light template.
  Token names and fog-area labels on the map now have a dark outline and are a
  little larger. Before, they were plain orange or lavender text that
  disappeared on bright maps.
- Divider lines in the side panels show up on light templates. They were faint
  white and vanished.
- The selected button in group initiative and group checks, and the
  Visible/Hidden button for a token, have readable text. The selected group
  buttons were white on near-white even with the default colours.

## [368] — 2026-11-21 — Main page on phones

Released 2026-11-21.

- **Phones open the character sheet on Main.** The bottom bar's first button is
  now Main, where Play used to be, and the sheet opens there. The phone-only Play
  page is gone. Its attacks, spell slots, Cast a Spell and the rests are all
  still on the Actions and Spells pages, which you reach from More and Spells.

## [367] — 2026-11-20 — Attacks follow your stats

Released 2026-11-20.

- **Weapon attacks now update by themselves.** When STR, DEX or the proficiency
  bonus changes, every attack row that comes from a weapon in the inventory shows
  the new attack bonus and damage straight away: on the sheet, and in what the
  table rolls. They used to keep the numbers from when the weapon was added.
- This works for changes made anywhere: the sheet page, Character Creator, the
  API, or another screen. A level change made outside the sheet now also moves
  the proficiency bonus, as typing the level on the sheet always did.
- Only the attack and damage of rows linked to an inventory weapon change. Rows
  you typed in yourself, and every row's name and notes, are left as they are.
- Weapons claimed from the treasury or bought in the shop use the sheet's own
  rules too. A damage value with its own modifier ("1d8+1") now comes out as one
  modifier ("1d8+4") instead of two ("1d8+1+3"). Shop weapons are now linked to
  their inventory item, so they follow later changes as well.

---

## [366] — 2026-11-20 — Table tokens show the right AC

Released 2026-11-20.

- **A token's AC (and speed) now follows the character sheet.** When DEX or worn items
  changed somewhere other than the sheet page (Character Creator, an API save, a change
  from another screen), the sheet showed the new AC but the stored value stayed old, so
  the table token, the initiative tracker and the HP panel kept the old number.
- The same applied to initiative, saving throws, skills, passive perception and the
  spell save DC / attack, which the table rolls from the stored values. They are now
  kept up to date as well.
- The server works these values out again on every character save, with the same
  rules as the sheet page, and tells linked tokens and open sheets about any that
  changed. Characters without ability scores (blank sheets) are left alone.
- Opening a sheet whose stored values are out of date now saves the correct ones
  straight away, which repairs existing characters.
- New `HOST` setting *(no frontend bump)*: the address the server listens on. Behind
  a reverse proxy on the same machine, set `HOST=127.0.0.1` so the app can be reached
  only through the proxy and nobody can fake `X-Forwarded-For` to get round the login
  lockout. Unset (the default) still listens on every interface, as Docker needs.

---

## [365] — 2026-11-17 — The DM's music on every page

Released 2026-11-17.

- The music the DM plays now continues on **every logged-in page**: the character
  sheet, the DM page, monsters, spells, treasury, handouts, calendar, stories,
  prepare map, waiting screens, playlists, loot and merchant. It used to play only
  on the table and in the music window.
- Each page picks the track up where it is. Changing page pauses it for about a
  second, because browsers stop sound when a page changes.
- Phones (iPhones always, Android sometimes) won't start sound on a new page until
  it is touched: the chip says **Tap to resume music**, and any tap starts it.
- A **now-playing chip** sits beside the bell, or in the bottom-right corner on
  pages without one. Tap it for this device's volume and mute, the same setting as
  the table's volume slider.
- Still one player per device, and **the window already playing always keeps the
  sound**: opening the table, the music window or another page never takes it over.
  When the playing window closes or changes page, the music window takes over if
  one is open, then a table, then any other page.
- On the DM's device the playlist still moves on to the next track when the DM is
  on another page.

---

## [364] — 2026-11-17 — Bulk edit in Details on a phone

- On a phone, selecting several tokens (DM) opens their bulk-edit panel (HP,
  conditions, initiative) in the **Details** sheet instead of under the turn order.
  Clearing the selection closes it. Computers keep it in the initiative column.
- Fixed: on a phone, a player tapping **Details** with no token selected saw their
  sheet reload over and over. It now loads once.

---

## [363] — 2026-11-17 — The table screen on a phone

Released 2026-11-17. Phones only: computers and tablets look and work
exactly as before.

- On a phone the **map fills the screen**. The toolbar becomes one line with the
  campaign name, the connection light and the bell.
- A **tab bar** along the bottom: **Map · Turn · Details · Chat · More**. Each opens
  a sheet over the map; one at a time. Tap the open tab, Map, the sheet's header or
  swipe it down to close it. Turn shows a "!" on your turn and a dot while combat
  runs; Chat counts unread messages.
- **Tapping a token** shows a short card: name, HP bar, AC and conditions with their
  rounds. Tap it or swipe up for the full details panel; its header goes back to
  the card. With nothing selected, Details opens a player's own sheet.
- **Turn** is the initiative panel, full width; tapping a name selects that token and
  moves the map to it. Selecting several tokens (DM) opened bulk edit there (moved to
  Details in v364).
- **Chat** opens nearly full height with a row of quick dice (d4 to d100) above the
  message box, which stays above the phone's keyboard.
- **More** holds what the toolbar did: roll mode (Ask, Normal, Adv, Dis), dice
  roller, next-damage crit, dice animation, follow the turn, the DM's Token, Music,
  Handouts and Waiting screen, search, settings, log out, today's weather and links
  to other pages.
- **Map tools** sit behind one round button on the map: Move, Pan, Ruler, Ping,
  Draw (and Multi-select and Notes for the DM). Away from Move a chip names the tool,
  with an X back to Move. Undo appears beside it after a move.
- The drawing tools stay in one row that scrolls sideways; music shrinks to the
  track name and volume; zoom becomes + and −; the minimap is hidden.
- Turned sideways, the sheets open as a drawer on the right.

---

## [362] — 2026-11-16 — Condition names in the durations list, CON button

- A **CON** button joins the condition buttons on the table. It lights up while the
  token is concentrating (set by casting a concentration spell) and marks or drops
  concentration by hand; damage then asks for the save as usual.
- The rounds list in the table's details panel shows each condition's full name
  ("Poisoned", "Frightened"). The rounds box was taking the whole row and cut the
  name down to its first letter.

## [361] — 2026-11-16 — Combat prompts close when answered

- Answering a condition-duration question (Decrease now / At end of turn / Disregard)
  now closes it. The answer always went through, but the box stayed on screen. The
  concentration prompt and the "Your turn" banner had the same fault and close
  properly too.

## [360] — 2026-11-16 — Faster combat, undo, phone view, DM navigation

*(Released to production 2026-11-16.)* The UX plan in `docs/plans/UX_PLAN_2026-11-16.md`,
all four parts in one release.

**Status and undo**
- **Undo instead of "Are you sure?".** Giving an item or coins, removing a token,
  changing HP, removing a condition and deleting a treasury item now happen at once,
  with an **Undo** button on the notice for 15 seconds. The DM can undo a player's give
  from the notification too. Undo is refused when the thing changed again since.
- **Connection light** beside the bell on every page: green when live, amber while
  reconnecting, red when offline. After a drop the table and the sheet fetch what they
  missed.
- The sheet's **"Not saved"** state stays in red with a **Retry** button, and tries again
  by itself after 10 seconds and when the connection comes back.

**Faster combat**
- **End turn** shows only for the player whose turn it is; the DM keeps Prev and Next.
  The server enforces it: a player can no longer end someone else's turn or step back.
- **"Your turn" banner** on the table and the sheet, and an **On deck** tag on whoever
  goes next.
- **Type to change HP:** `-7` deals damage, `+5` heals, `20` sets HP, with a preview of
  the result. On the table's HP box and the sheet's.
- **Condition durations.** A condition can be given a number of rounds. When the token's
  turn starts, its player (or the DM) is asked: decrease now, at end of turn, or
  disregard. The rounds left show on the token.
- **Concentration.** Casting a concentration spell marks the caster. Damage asks for a
  Constitution save (DC 10 or half the damage); the player rolls it from the prompt and
  a failure ends the spell. 0 HP ends it outright.

**Phone view**
- The character sheet gets a **bottom tab bar** on phones (Play, Spells, Items, More) and
  a **Play** page with attacks, actions, spell slots, Cast a Spell and the rests.
- On the table, the details panel is a **bottom sheet** over the map on phones, folding
  to a "Details" button.

**DM navigation**
- A **DM bar** under the header of every DM page, with the current page marked.
- **Ctrl+K search** for the DM and players: pages, monsters, spells, items, handouts,
  characters and a few actions (start combat, next turn, end combat). Players find only
  what they can already see.
- **Empty lists** (monsters, spells, handouts) say what goes there and offer the next step.
- A **new-campaign checklist** on the DM page: add characters, invite players, upload a
  map, prepare an encounter. Each step ticks itself off.
- **Preferences** behind a gear beside the bell: dice animation, reduce motion, and the
  notification switches, saved on this device.

## [359] — 2026-11-15 — Fifth-edition wording, SRD attribution, licence clean-up

*(In the repository; production stays on 358 until the next upload.)* About how the project presents itself; no change to how the app
works.

- **Fifth-edition wording.** "D&D 5e" is gone from the character sheet's page title,
  the login tagline, the app and console install descriptions and the README and
  FEATURES titles. They now say "fifth-edition" or "5e". The server package is
  renamed from `dnd-sheet` to `rpg-play`.
- **SRD attribution and notice.** The README and THIRD-PARTY-NOTICES.md now carry the
  attribution the SRD 5.1 / 5.2 Creative Commons licence asks for. They also say the
  project is not affiliated with Wizards of the Coast, and name the D&D trademarks
  only to describe compatibility.
- The character sheet's look-up links beside Class, Background, Species and Feats
  are removed.
- **Licence clean-up.** LICENSE names the work RPG Play (including the RPG Table apps)
  and excludes the third-party parts listed in THIRD-PARTY-NOTICES.md. The server and
  desktop packages now point at LICENSE instead of saying nothing or "UNLICENSED".
- The campaign-picker screenshot is back in the README, taken on the demo campaign.
- The two character-sheet screenshots are removed from the README (they showed a non-SRD
  background name), to be retaken later.
- The two old parchment background images, which nothing uses any more, are removed.

## [358] — 2026-11-15 — Give a monster to a player as a companion

*(Released.)*

- On the Monsters page, a monster has a **Give as companion…** button, on both the
  My Monsters and the 3rd Party tabs. Choose a character and the monster goes into
  their Companions tab with its full stat block, attacks and portrait. It's the same
  companion a summon spell makes: the player summons it onto the map from the
  table's Companions tab. Use it for a familiar, a tamed beast or a mount.
- The player gets a notification. Giving the same monster again updates that
  companion instead of adding a second one.

## [357] — 2026-11-15 — SRD-only repository, setting content per server

*(Released.)* The public repository now holds only SRD game content. A
server's own setting comes from a folder outside the repository, so a game set up
with that folder looks and works exactly as before.

- **Local content.** The server reads a folder named by `LOCAL_CONTENT_DIR` at
  start-up (`Application/local-content/`, never committed). It holds three files:
  - `calendar.json`: month, festival and year names, the week name and the era
  - `summons.json`: summon spells beyond the SRD
  - `classes.json`: extra classes for XML character import

  See *Local content* in the README.
- **Calendar.** The built-in calendar has generic names (Month 1–12, Spring Festival,
  Leap Day…) and no era after the year. The Calendar of Harptos (month names,
  festivals, Roll of Years, "Tenday", "DR") is now `calendar.json`. Saved dates are
  unchanged: festivals keep their keys. The DM calendar's month and festival pickers
  are filled from the calendar instead of being written into the page.
- **Summon spells.** Built in: the SRD's (Find Familiar, Find Steed, the Conjure
  spells, Animate Dead, Create Undead, Giant Insect, Summon Dragon). The others
  (Summon Beast, Fey, Undead and the rest, Find Greater Steed, Tiny Servant…) are
  in `summons.json`.
- **Character import.** The Artificer moved to `classes.json`.
- **Import from books** reads its data from `BOOK_DATA_URL` in the server's `.env`.
  The repository no longer names a source or lists book titles; names come from the
  source's own `books.json`. Without it, the three import screens say that book
  import is not set up. Spells, monsters and items already imported are untouched.
- **Repository clean-up** *(no effect on a running game)*:
  - The retired AI DM is removed.
  - Ten screenshots showing book content, a real campaign or music titles are removed.
  - Test fixtures use invented names in place of book spells, places and characters.
  - Story images are no longer tracked.
  - New `THIRD-PARTY-NOTICES.md`: font licenses, the CodePen dice credit and the
    libvips note.

## [356] — 2026-11-15 — Giving items and coins, Send to chat, Cast-only spells

*(Released.)*

- **Give items to other players.** Each item on the character sheet's Inventory tab has
  a **Give** button, and each item on the table's Items tab has a hand icon. Choose
  who gets it and it moves straight to their inventory, exactly as you held it: an
  unidentified item stays unidentified, and spent charges stay spent. A worn item comes
  off first. A weapon's attack row moves with it, worked out again with the new
  owner's numbers.
- **Give coins.** **Give coins to…** under Coins on the sheet, or **Give coins** at the
  top of the table's Items tab. Coins move as they are: gold goes as gold, and you
  can't give more of a coin than you have.
- The person receiving gets a notification. The DM also gets a quiet note of every
  hand-over between players. The DM can give on behalf of any character.
- **Send to chat** for items, spells, companions and actions, on the sheet and the
  table. Look for the speech-bubble button. A card with the name, key stats and
  description is posted to the table's chat.
- **Spells only have Cast.** The spell attack and spell damage buttons are gone from
  the sheet's Actions tab and the table's Combat tab, along with the table's "Spell
  Atk" attack row. The Spell Atk Bonus field on the Spells tab no longer rolls when
  clicked. Roll a spell's attack and damage from the card that Cast posts in chat.
- **Saving Throws are at the top of the table's right panel**, above Initiative /
  Prof. Bonus / Passive Perception / Spell DC and the Abilities. They're always in
  view, so you no longer open the Skills tab to roll a save. The Skills tab now holds
  only skills.
- **Initiative no longer closes a player's right panel.** When the turn passes to a
  token the player can't open (someone else's character, or a monster), the panel
  stays on what it was showing. It goes back to following the turn when the turn
  reaches one of their own tokens.

## [355] — 2026-11-12 — Spell details in "From library"

*(Released.)*

- On the character sheet, **From library** shows a spell's details before you add it.
  Tap or click a spell's name, or the arrow beside it, to open its casting time, range,
  components, duration, classes and full description, including higher-level casting.
  The checkbox still picks the spell, and opening the details does not pick it.

## [353–354] — 2026-11-12 — Measured areas in the draw tool

*(Released.)*

- The draw tool has a new **Area** mode next to Draw and Select, for a spell's or an
  effect's area drawn to size in feet:
  - **Square:** side length.
  - **Circle:** radius.
  - **Cone:** length; it is as wide at its end as it is long.
  - **Line:** length × width.

  Set the shape, its size and an optional name (e.g. "Fireball"), then click the map to
  place it.
- After placing it the tool switches to Select with the area picked, ready to drag into
  position.
  - **Snapping:** it snaps to the grid as areas sit in play. A square's edges sit on
    grid lines, a circle is centred on a grid corner, and a cone or line starts on a
    corner, the middle of an edge or a cell's centre.
  - **Shift:** hold it to move freely.
  - **Turning:** drag the handle at a cone's or line's tip to aim it, in 15° steps
    (free with Shift).
- Each area is labelled with its name and size ("Fireball · 20 ft radius"). Everyone
  at the table sees it live and on the minimap.
- Selecting an area shows its fields in the toolbar, so its shape, size, width or name
  can be changed afterwards. Delete removes it, as with any drawing.
- Fix: the draw tool's default colour was a CSS variable that the map could not read,
  so new drawings came out black until a colour was picked. They now start in the
  intended red.

## [352] — 2026-11-12 — "Cannot find a suitable monster"

*(Released.)*

- When a summon spell finds no fitting monster among the imported 3rd Party books, the
  pop-up now says "Cannot find a suitable monster." Nothing is fetched from anywhere
  else.

## [350–351] — 2026-11-12 — Summoned companions carry their full stat block

*(Released.)*

- A companion made by a summon spell keeps the monster's whole stat block. The values
  for the slot used are filled in: HP, AC, damage, and the caster's spell attack.
- On the table, its panel reads like a monster's: size, type, CR and every speed;
  rollable ability checks, saving throws and skills; its attacks; its other actions,
  bonus actions and reactions; traits; and defenses, senses and languages. The rolls go
  to chat as the companion ("Owl (Arwil)").
- On the character sheet, such a companion has a **Stats** button that opens the full
  stat block. Editing the companion by hand keeps the stat block.
- Companions built by hand look as before.
- *(no frontend bump)* Summon spells search only the 3rd Party books imported into the
  campaign; nothing is fetched from anywhere else. When a creature is in more than one
  imported book, the 2024 version is preferred over the 2014 one (XPHB before TCE).

## [348–349] — 2026-11-12 — Summon spells add their creature to the companions

*(Released.)*

- Casting a summon spell finds the monster it calls up among the campaign's
  3rd Party monsters (the imported books, not the DM's custom monsters) and adds it
  to the caster's companions. If that creature is already there, it is updated, not
  added twice. A creature found in several books is offered once: from the book the
  spell names, otherwise from the newest core book.
- How the creature is found: the stat block the spell names (Summon Beast → Bestial
  Spirit; Find Familiar → Bat, Cat, Owl…), a monster marked as summoned by that spell,
  or the spell's rules: creature type and highest CR, which can grow with the slot
  (Conjure Animals: beasts up to CR 2; Conjure Elemental: an elemental up to the
  slot level).
- With exactly one match the creature is added straight away. With several, the player
  picks one, and only monsters the spell allows are shown. With none, the player is
  told so.
- Scaled stat blocks (the Summon spirits, the Otherworldly Steed) get their HP, AC and damage for the slot used,
  and their attack bonus from the caster's spell attack.
- Known summon spells work on their own. Any other spell can be ticked "Summons a
  creature" in the sheet's spell editor.

## [346–347] — 2026-11-12 — Minimap moves to the top right; Details header stays in view

*(Released.)*

- The minimap now sits in the top-right corner of the map on the table and on Map Prep
  (it was bottom left). On a phone's Map Prep it drops below the tool bar while a tool is on.
- Table: the right panel's "Details" header stays pinned at the top while the panel
  scrolls, so it can be folded away without scrolling back up.

## [339–345] — 2026-11-12 — DM notes on maps; readable hidden-item labels; Map Prep on phones; minimap

*(Released.)*

- **Notes tool on the table** (DM only, key **T**): click the map to drop a note pin with a
  title and text; click a pin to edit or delete it; drag a pin to move it. With the Move
  tool, clicking a pin shows the note in the map menu with the fog and items under it.
- **DM Notes on the Prepare Map page:** *Add Note*, then click the map. Notes are listed in
  the sidebar to edit, delete (with undo) and drag in Move mode. They are saved with the
  map, included in map export/import, and come to the table when the map is loaded
  (replacing the table's notes, like fog and items).
- Notes never reach players: they are left out of every player response and are
  broadcast to the DM alone. They stay when the map image changes or the table is cleared.
- **Hidden-item text is a readable size**, on the table and on Prepare Map. The icon and
  label used to be capped at 12px and 9px whatever the grid size. Now they grow with the
  cell, never get smaller than 11px on screen when you zoom out, and are outlined so they
  read over any map. On an item too short for both, the label goes just below it; a
  long label is cut with "…". Note titles use the same size.
- **Map Prep redesigned for phones** (desktop unchanged). The map fills the screen, with
  a tab bar along the bottom: Maps, Fog, Tokens, Notes, Items and More. A tab opens that
  section as a sheet over the map; tap it again to close. The toolbar keeps the map name,
  Move and Save; Image, Export, Load to Table, Delete and the grid settings are under
  **More**. Drawing fog, placing an item, token or note, or moving things puts the sheet
  away and shows "Tap the map…" with **Done**; the sheet comes back when the tool ends.
  **+ / − / Fit** zoom the map, which scrolls when zoomed in. Controls are touch-sized and
  fields use 16px text, so iPhone does not zoom in while you type. Before this, the
  sidebar took the whole screen and the map was a sliver beside it.
- **Minimap** on the table (for everyone) and on Map Prep: the whole map in the
  bottom-left corner with a frame for the part on screen; click or drag on it to move
  there. It is drawn from what that viewer already sees, so a player's minimap shows
  their fog as solid and no hidden tokens. It can be folded away to a button, which each
  browser remembers.
- **Map Prep zoom and pan on desktop too:** the mouse wheel zooms at the pointer (up to
  6×), + / − / Fit buttons, scrollbars when zoomed in, and dragging an empty spot pans
  the map when no tool is on. A map opens fitted to the screen, as before.
- Full campaign restores now keep a prepared map's notes and its placed tokens *(the
  tokens were dropped before)*.

## [335–338] — 2026-11-12 — 3rd Party magic items in the treasury

*(Released.)*

- **Treasury → Books…** imports the magic items of whole 5etools books (the 2024 and 2014
  DMGs, Xanathar's, Tasha's and 70 more; about 2,100 items) into the campaign's
  **3rd Party item catalogue**. Generic items such as "+1 Weapon" or "Flame Tongue" come in
  as one generic item each. The files are downloaded, imported and discarded.
- **Homebrew upload:** a 5etools homebrew JSON file of your own goes into the same catalogue.
  Its base items and copies are resolved against the core data. Items without a rarity are
  skipped and counted.
- **From book…** in a pile searches the catalogue by name, book, rarity and kind, shows the
  item, and adds a hidden copy to the pile. The copy is an ordinary treasury item. Kind,
  armour AC, shield bonus, weapon bonus, damage and properties, spell attack/DC bonus,
  charges, attunement, price and description are filled in from the book.
- Importing a book again updates its items in place. Removing one asks first; copies
  already in piles are not touched. Catalogue items are not part of backups.
- **Fix: magic weapons given or bought from the treasury.** The sheet's item editor showed
  the magic bonus as blank (it arrived as "+2"), so saving the item set it to 0. The bonus
  now arrives as a plain number, and the editor also reads the old "+2" form on copies
  already given. Spell attack and save DC bonuses and weapon properties now reach the sheet
  too. The attack row is linked to its item, so editing the item no longer adds a second
  attack row. The sheet's item details now show a weapon's magic bonus, damage and properties.
- **An item's Use button posts what the item does.** On the sheet and on the table, the chat
  card now carries the item's description under "uses a charge · N left", as a spell's card
  does (long texts are cut to fit the chat).
- **Fix: the DM using an item on a character's sheet.** The card arrived as raw markup in the
  chat. The chat now recognises the DM's login when the sheet sends it, so the card is formatted.
- **Fix: pages opened by IP were not live** (chat, rolls and turns arrived only on refresh).
  A `WS_URL` naming localhost was handed to every page, so a phone on the LAN dialled its own
  localhost. Such a page now uses the address it was loaded from. A real `WS_URL` (production's)
  is used as before.

## [334] — 2026-11-12 — Remove a spell book; book removal keeps what is in use; "3rd Party" monsters

*(Released.)*

- "Official monsters" are now called **3rd Party** monsters wherever they appear: the
  Monsters page tab, badge and Books… dialog, the table's Add Token tab, and the
  monster pickers.
- Removing a book (spells or monsters) asks first, in the page's own dialog, saying how
  many entries it will remove and what stays.

- The Spells page's **Import from books** list has a **Remove** button next to every book
  the library holds. It takes that book's spells out of the library, except the ones a
  character has taken, so those sheets keep their link to the library spell.
- Removing an official monster book now keeps the monsters a table token, an initiative
  entry or a prepared map uses, so nothing loses its stat block. Both say how many were
  removed and how many were kept.
- Re-importing a book still replaces each spell or monster in place: same id, new text,
  nothing deleted first. Tests now pin this down.

## [333] — 2026-11-11 — Book names in the Official monsters filter

*(Released.)*

- The book filter on the Monsters page's Official tab shows the books' names
  ("Monster Manual (2025)") instead of their codes (XMM), without opening Books… first.
- README: the spellcasting redesign, the spell library, monster spellcasting and official
  monsters are described, and every page screenshot that had gone stale is retaken. *(no frontend bump)*

## [332] — 2026-11-11 — Official monsters get their own tab on the table

*(Released together with v331.)*

- **Add Token on the table has an Official tab.** Official monsters are searched there,
  separately from your own monsters on the Monsters tab. Switching tabs clears the
  selection, so a pick on one tab never becomes a token from another.

## [331] — 2026-11-11 — Official monsters from the books

*(Released together with v332.)*

- **Official monsters.** The Monsters page has a second tab, **Official**. With **Books…**
  the DM imports whole 5etools bestiary books into the campaign shown (all 114 books are
  about 4,700 monsters). The files are downloaded, imported and discarded, as with the spell
  books. Adventure monsters that copy another book's stat block (most of Curse of Strahd)
  come in whole. A book can be imported again to update it, or removed.
- **Read-only, but usable everywhere.** Official monsters cannot be edited, given a portrait
  or deleted. They go into initiative, onto the table (Add Token searches them as you type)
  and onto prepared maps like the DM's own monsters, show their stat block in the side
  panel, and cast their spells.
- **Copy to My Monsters** makes an editable copy. Tokens of the official monster stay as
  they are.
- Official monsters are not part of backups. Importing a book again after a restore
  reconnects every token, because an official monster's id comes from its book and name.

## [330] — 2026-11-11 — Monsters whose spells are written as text can cast

*(Released together with v329.)*

- **Cast a Spell now works for monsters whose spellcasting is only text** — an action or
  trait named *Spellcasting* / *Innate Spellcasting* with lines like "At will: …",
  "1/day each: …", "Cantrips (at will): …" or "3rd level (2 slots): …". This covers the
  2024-style stat blocks, homebrew monsters such as Denizlerin Ecesi, and every monster
  saved through the monster editor. The DC and to-hit are read from the same text.

## [329] — 2026-11-12 — Monsters cast spells

*(Third and last part of the spellcasting redesign. Released together with v330.)*

- **Cast a Spell for monsters.** When the DM selects a monster whose stat block has
  spellcasting, its panel on the table shows a **Spellcasting** section: **Cast a Spell**,
  **Rest**, **Rest all monsters**, and what is left of each spell group. The Cast a Spell
  window lists the monster's spells grouped as its stat block does (At will, 2/day each,
  1/day, Level 3 slots…); spent ones are greyed out, and a slotted spell can be cast with a
  higher slot.
- **Every token keeps its own uses.** Two Mages on the table run out of slots separately.
  Rest gives one monster all its uses back; Rest all monsters does it for the whole table.
- **The card in chat** shows the spell under the monster's identifier (players never see
  its name), with the stat block's save DC and spell attack and the damage scaled for the
  slot. A hidden monster's card goes to the DM only.
- Spells in the campaign's library bring their full text and damage; a spell the library
  does not have still casts, by name.
- Players are never sent a monster's spell uses.

---

## [328] — 2026-11-12 — Faster pages

*(Needs `npm install` on the server once: a new package.)*

- **Pages load faster.** The server now compresses what it sends: the character sheet's
  page goes from 89 KB to 16 KB and its scripts and styles from about 600 KB to 180 KB,
  which matters most on a slow or uneven connection and on the first visit after each
  release. Live updates (chat, tokens, dice) are not compressed, so they still arrive at
  once.

---

## [324–327] — 2026-11-12 — Cast a Spell on the console, and class rules

*(324–326 were local test builds; 327 is the release. Fourth part of the spellcasting
redesign; the third, monsters, is on hold.)*

- **Rituals without preparing.** A ritual spell that is not prepared appears under the
  Ritual filter of the Cast a Spell window (and in a Rituals group on the console) and can
  be cast as a ritual, never with a slot.
- **Warlocks and Sorcerers know their spells.** When the sheet's Class says Warlock or
  Sorcerer, every spell is always ready and the "no preparing" box is ticked and locked.
- **Pact Magic.** A Warlock's sheet has a Pact Magic card: pact slots, their level (or
  **From Warlock level**) and how many are used. Spells cast with a pact slot are cast at
  the pact level; pact slots come back on a short rest. They show, clickable, on the table
  and the console beside the spell slots.
- **Mystic Arcanum.** A Warlock's spells of level 6–9 are cast once each per long rest,
  without a slot.
- **Sorcery Points and Font of Magic.** A Sorcerer's sheet has a Sorcery Points card:
  maximum, spent and left, and Font of Magic — spend a slot for points equal to its level,
  or points to get a spent slot back (2/3/5/6/7 for levels 1–5). Points come back on a
  long rest.
- **Metamagic.** Tick the Metamagic options the Sorcerer knows; the Cast a Spell window
  (and the console's cast view) offers them, paid in sorcery points (Quickened and
  Heightened 2, the others 1). The card in chat names them, and Quickened turns the casting
  time into a bonus action. The server refuses Metamagic the points cannot pay for.
- **Slots fill themselves from Level and Class.** Spell slot totals, a Warlock's pact
  slots and a Sorcerer's sorcery points follow the sheet's Level and Class: full casters
  (Bard, Cleric, Druid, Sorcerer, Wizard), half casters (Paladin, Ranger, Artificer) and
  third casters (Eldritch Knight, Arcane Trickster, by subclass) each use their table, and
  a multiclass Class such as "Wizard 5 / Cleric 3" adds the levels up by the multiclass
  rules. "Used" counts are kept. **Fill from level** on the Spell Slots card does it at
  once for a sheet that already exists.
- **Always prepared.** A spell given by a feat, a subclass feature or an item can be marked
  **Always prepared** in its edit window: it is always ready to cast, is not counted among
  prepared spells, and still uses spell slots.
- **"Can be cast for free"** is the new name of "No spell slot needed": the spell can be cast
  without a slot (at will, or a set number of times per short or long rest), and once its
  free uses are gone it can still be cast with a slot.

- **Casting from the console.** On the console's info panel, a character's Spells part
  (and the spells in its Combat part) now has **Cast** on every ready spell, with **Post**
  beside it. Choosing one opens its cast view: the spell's facts, one row for each way to
  cast it — a slot of its level or higher, its own free use, or a ritual — with spent ones
  greyed out, the save DC and damage at that level, a **Cast** button and the spell's
  full text. A spell that cannot be cast at all is greyed out in the list, with the reason.
- Built from ordinary rows and buttons, so it works by touch and with the gamepad's
  D-pad and A button like the rest of the panel. The DM can cast for any character, a
  player for their own.

---

## [322–323] — 2026-11-11 — Cast a Spell

*(322 was a local test build; 323 is the release. Second of four parts of the spellcasting redesign.)*

- **Cast a Spell.** A button on the character sheet (Spells and Actions tabs) and on the
  table's character panel (Spells and Combat tabs, and in the pop-out) opens a list of the
  spells the character can cast now, filtered by Action, Bonus, Reaction or Ritual. Each
  ready spell also has its own **Cast** button.
- **Slots are spent for you.** Pick a spell, then how to cast it: a spell slot of its level
  or higher (upcasting), its own free use, or as a ritual. Levels with no slots left are
  greyed out, and a spell with nothing left to cast it with is greyed and cannot be chosen.
  The server checks and spends the slot, so two screens cannot both use the last one.
- **A spell card in chat.** Every cast posts a card: the spell, the level it was cast at,
  casting time, range, duration and components, its save DC, and **Attack** and
  **Damage** buttons for the caster and the DM. Damage is already scaled for the slot
  (Fireball at level 5 is 10d6), and a cantrip's for the character's level.
- Spells no longer link out to 5e.tools; their text is on the sheet and the card.
- The pop-up shows the chosen spell's components, full description and your notes under
  its casting time and range.
- **The table panel's Spells tab is gone.** Casting is the Cast a Spell button, and the
  spell slot markers (still clickable, to fix a slot by hand) moved to the Combat tab.

---

## [320–321] — 2026-11-11 — A spell library, and spells that know where they come from

*(320 was a local test build; 321 is the release. First of four parts of the
spellcasting redesign; the Cast a Spell button comes in the next one.)*

- **Spell library for each campaign.** The DM has a new **Spells** page (DM screen →
  Spells): import spells as 5etools JSON — one spell, a list, or a whole spell file, and
  several files at once — then browse them by level, class and book, read each one, and
  delete what is not wanted. Importing a spell the library already has replaces it.
- **Players add spells from the library.** The sheet's Spells tab has **From library**
  (search, level and class filters, starting on the character's own class) and **Import
  JSON**, which adds pasted or uploaded spells to the sheet and to the library. A spell
  added from the library brings its description, casting time, range, components and
  duration with it.
- **The Spells tab is rebuilt.** Spells are listed by level with their casting time
  (Action, Bonus, Reaction, or the time in words), concentration, ritual, range and
  duration; click a name for the full text. Every detail is edited in one window.
- **Where a spell comes from.** Each spell can say its source: Class, Subclass, Feat,
  Species, Class feature, Item or Other, plus which one — "Feat: Magic Initiate".
- **Spells that need no slot.** Tick "No spell slot needed" for a feat's or species'
  free casting, and give it uses that come back on a short or long rest — or leave the
  uses empty for at will.
- **Characters who do not prepare.** "Knows its spells, no preparing" (Warlock,
  Sorcerer…) makes every spell always ready and hides the Prepared column.
- **Rests refill spells.** A long rest now empties every spell slot level's "used" count
  and refills spell uses; a short rest refills what recharges on one. The Spell Slots
  card has its own Short Rest and Long Rest buttons.
- The table's spellbook and the console's sheet show the same spells: their "Ready"
  filter means castable now (cantrips, no-slot spells, prepared spells), and the Actions
  lists show the ready spells that take an action, a bonus action or a reaction.
- Existing characters keep every spell: the old spell rows are converted when a sheet is
  opened, and old backups and XML files still import. Backups gain a **Spell library**
  section.
- **Import whole books.** The DM's Spells page has **Import from books**: tick the books
  (Player's Handbook 2024 and 2014, Xanathar's, Tasha's and the rest) and every spell in
  them goes into the library of the campaign on screen. The files are downloaded,
  imported and discarded; nothing is kept on the server.
- **Spell import script** *(server side, run by hand)*: `scripts/import_spells.mjs` fills a
  campaign's library with every spell from the official books and links the spells already
  on its character sheets, adding their descriptions. A dry run lists every change first.
- A reaction's casting time can now hold its whole trigger ("1 Reaction, which you take
  when…"); it was cut off at 120 characters.

---

## [313–319] — 2026-11-01 — Critical hits, and rolls you can see

*(313–318 were local test builds; 319 is the release.)*

- **Critical damage, by the 5e rules.** A critical hit rolls all of the attack's damage
  dice twice and adds the modifiers once: `1d8+3` becomes `2d8+3`, and every typed part
  doubles (`1d6 piercing, 2d8 fire` → `2d6 piercing, 4d8 fire`). Flat damage is not doubled.
- **A natural 20 on an attack makes the damage a crit by itself.** On the table the
  Hit prompt turns red, reads "critical hit!" and leads with **Crit**. A monster's
  attack, which rolls damage from a separate row, carries the crit to the next damage
  roll. The character sheet and the console's second screen do the same.
- **A Crit button on the Hit prompt** for features that crit on less than 20, or a
  paralysed target, plus a **"Next damage is a crit"** switch in the dice options
  for any other damage roll. Chat takes **`/crit 1d8+3 slashing`**.
- Crit damage is labelled **(Crit)** in chat and in the roll history.
- **Fix: multi-selection skipped the first token.** Clicking a token, then
  shift-clicking others, left the first one out of the selection while it still
  looked selected, so a group saving throw or check never rolled for it, and bulk
  HP, conditions, show/hide and initiative passed over it. It now joins the
  selection; a shift-drag box keeps it too.
- **Group rolls notify like every other roll.** A group check, save or initiative
  posted under the name of the token open in the side panel (the first one
  selected), and its notification was a chat message with the whole table squashed
  into one line. It now posts as the **DM**, its chat heading counts the rolls
  ("DEX Save — 3 rolls"), and its notification is an ordinary 🎲 dice one: each
  token's result is a roll line ("Goblin 15 (DEX Save)") and counts as a roll, so a
  3-token save reads **"DM rolled 3 times"** and folds with the DM's other rolls.
  Its pop-up reads "DM rolled DEX Save for 3 tokens" with every result.
- **The DM sees group rolls in the bell.** A roll is announced to everyone but the
  person who made it, and group rolls come from "DM", so the DM never had them,
  and a DM-only group roll (hidden tokens, group initiative) reached nobody. Group
  rolls now always reach the DM's bell and pop-up; the table's separate "Rolled …
  for 3 tokens" message is gone, since the pop-up now carries the results.
- **Folded roll notifications list every roll.** A burst of rolls from one person
  shows as one row, "Aliyr rolled 12 times", which used to say only the latest
  result. The row now lists the rolls, newest first, one per line ("10 (Longsword
  Dmg (Crit))", "18 (Longsword Atk)", …), up to 12 with "… and N earlier" below.
  Folded chat messages list each one the same way.
- **Rolls pop up on screen.** Every roll (attacks, damage, checks, saves) and
  every table chat line, group rolls included, now shows as a pop-up as well as in
  the bell; before, only alerts did. A pop-up names the one roll that just came
  in, even when the bell folds it into a "rolled 12 times" row.
- **Pop-ups stack and stay.** A new one goes on top and any already showing move
  down, so two rolls in a row are both on screen. Each stays 30 seconds (was 6)
  or until its **×** is clicked; past eight at once the oldest make room. The
  bell's ⚙ settings have a switch to turn the roll and chat pop-ups off.
- **One kind of pop-up, top centre.** The table's own messages ("Rolled DEX Save
  for 3 tokens", "Critical hit!", errors) used a separate plain bar; they now use
  the notification pop-up too, with errors edged in red. The whole stack moved
  from the top right to the top centre of the screen.
- **Fix: a hidden roll could reach the players' bell.** Rolls fold together by who
  rolled, without checking who each roll was for. So a blind handout check, or the
  DM's private initiative roll, made within 45 seconds of a public roll by the same
  name folded into the row the players could see, with its result. In the other
  direction, a public roll after a hidden one was folded where only the DM saw it.
  A roll now folds only into a row with exactly the same audience.
- **Group initiative is DM-only,** like rolling one token's initiative from its
  panel: the DM's chat and bell show each die, players see the order in the tracker.
- **Hidden tokens stay hidden in group checks and saves.** Visible tokens' results
  post to everyone as before; the results of tokens hidden from players go in a
  second message, "… · hidden tokens", that only the DM sees. Before, a hidden
  monster's label and result showed in every player's chat.
- **A hidden token's rolls stay with the DM, everywhere.** When the DM rolled an
  attack, damage, save or check for a token hidden from players (from its panel,
  the chat's /r, or the console), it went to every player: chat, bell, pop-up and
  the 3D dice. Such a roll is now DM-only in all four, and so is a hidden
  monster's **Use** card. The server takes the DM-only mark from the DM alone.
- **A bell for players on the table.** It sat with the DM's tools, so players had
  none there; it now sits beside Logout for everyone.
- **The character sheet's "Alerts" button is now the bell icon,** as on the table.
- *(backend)* `POST /api/dice/broadcast` takes `dmOnly: true` from the DM: the
  dice reach DM connections only.
- *(backend)* A text message may carry `dmOnly: true`, from the DM only (a player's
  is ignored): it is kept from players in the log, the live feed and the bell,
  exactly as a `dmOnly` roll is.
- *(backend)* `POST /api/chat` takes an optional `notice` `{ label, rolls: [{ name,
  total }] }` on a public text message, marking it a group roll: it is announced as
  dice, a line and a count per token. Not stored in the chat log. `notify()` takes
  `lines` (several rolls in one event) and `toastTitle`/`toastBody`; a notification
  row is created with its count.

---

## [312] — 2026-10-28 — Unique monsters

- **A "Unique" choice on a monster**, in the monster editor under Source, for a named
  creature such as a villain or a dragon. The monster list and stat block show it.
- **Only one token of a unique monster on the table.** Adding a second one, from the
  table's Add Token dialog or the prepared-map editor (place or duplicate), says it is
  already there. The server refuses it too.
- **It is called by its name.** Its token is labelled with the monster's name instead of
  a letter and number, and the identifier box is greyed out for it.
- Loading a prepared map that holds a unique monster twice (placed before it was marked
  unique) puts one token on the table, under its name.
- A token identifier can now be up to 60 characters (it was 20), so a long name fits.

## [311] — 2026-10-28 — Make an item unidentified again

- **"Make unidentified"** on an identified treasury item, next to the line saying it is
  identified in the editor and in the item's ⋯ menu. It is for an item identified by
  mistake.
- **Copies players already hold go back too.** They show the unidentified name again
  (the second name if the item has one, otherwise the real name marked
  "(unidentified)"). The description, bonuses, charges and attack row are hidden again,
  and a worn or attuned copy is taken off. Identify brings everything back.
- Neither Identify nor Make unidentified is offered as an Undo: the other button is the
  way back.

## [310] — 2026-10-28 — Treasury: piles

The DM's treasury (`/treasury.html`) is rebuilt around **piles**: a chest, a hoard, a
merchant's stock. A pile is what used to be a tag, so every item is already in the right
pile.

**Every pile at a glance**
- The screen opens on a card per pile: its name, how many items, where they are
  (Hidden, Free loot, On sale, or a mix), the first few names and pictures, and your note.
- **One switch per pile** (Hidden / Free loot / Shop) moves all of its items at once,
  and Undo puts them back. You can still move one item on its own; the pile then reads
  "Mixed".
- **Unsorted** collects items that are in no pile.
- **Search** on the overview finds an item in any pile.

**One switch for the shop**
- *Shop open / Shop closed* sits beside the title. Whatever is in the shop is on sale
  while it is open. The separate list of tags on sale is gone: shop items whose tag was
  not on sale are now **Hidden**, so players see exactly what they saw before.

**Inside a pile**
- **A simple list:** picture, name, where it is, price and stock. A ⋯ menu on each item
  holds where it is, Give one to…, Move to pile, Identify, Duplicate and Delete.
- **Drag an item** onto another pile in the list beside it to move it there.
- **A private note** under the pile's name, such as "Behind the altar, DC 15
  Investigation". Only the DM sees it.
- **Give pile…** hands out the whole pile: everything to one character, or a character per
  item to split it. Each character gets one notification listing what they received.
- Rename a pile by clicking its name. Renaming it onto an existing pile merges the two.
  The ⋯ menu deletes a pile, either keeping its items (they go to Unsorted) or with them.

**The item editor is one scroll**
- No tabs. Give and Identify are at the top, then picture and kind, where it is, pile,
  price and stock, and what players read. Weapon, armour, bonuses, charges and history
  fold open below.
- **Price is one box:** type "50", "7 sp" or "2 pp 5 gp". **Stock** takes a number or ∞.

**Requests**
- A banner across the top lists every player waiting for loot, with Give and Decline on
  each line. It is only there while somebody is waiting.

**Removed:** the row checkboxes and bulk bar (the pile switch, drag and pile delete
cover them) and the single-key shortcuts. Esc steps back, / searches, N adds an item to
the open pile, Ctrl+Z undoes.

*(Server)* New routes `GET/POST /api/treasury/piles`, `POST /api/treasury/piles/delete`
and `POST /api/treasury/give-many`; a `treasury_piles` table holds pile notes and is
included in the Treasury backup.

## [309] — 2026-10-28 — See token pictures in full

- **The hover card over a token shows its picture.** Clicking the picture opens it
  full-size (the original upload) in the lightbox. The card stays a moment after the
  pointer leaves the token so the picture can be reached; a card for a token without a
  picture closes at once, as before.
- **Right-click → View picture, for everyone.** On a token you control the menu gains a
  *View picture* line. On anyone else's token a player now gets a small menu with just
  *View picture* (it used to be the browser's own menu). Only tokens on that player's
  map; a monster under fog or a token with no picture keeps the browser's menu.
- A player can right-click their own hidden token (a companion they hid); the menu found
  only visible ones.

## [308] — 2026-10-28 — Players own their companions

- **A Companions tab on the character sheet.** Players build their familiars, summons
  and animal companions there: name, picture, max HP, AC, speed, size, initiative bonus,
  a list of attacks (name, to hit, damage) and notes. Saved with the character as
  `_companions`, and visible to the DM on the player's sheet.
- **Summon from the table.** A character's right panel gets a Companions tab with a
  Summon button per companion (for the player and the DM). The token lands in the
  nearest free cells beside the character's token, at full HP every time. Summoning the
  same one again adds a numbered copy ("Wolf 2") for Conjure Animals.
- **The player runs it.** On their own companion a player can apply damage and healing,
  set temp HP and conditions, rename it, give the token its own picture, hide it from
  the other players, and dismiss it. The DM can still do everything to it.
- **Initiative per companion.** Set on the sheet: *Shares my turn* (no row of its own) or
  *Own initiative*, rolled from its panel into a row of its own in the tracker.
- **Its attacks roll into chat under its name**, as "Owl (Arwil)", with the usual
  Miss / Roll damage prompt.
- Server: new `POST /api/table/companions/summon`, `POST /api/table/companions/:id/initiative`
  and `POST /api/characters/:id/companion-portrait`; token type `companion` with a new
  `companion` column; a companion's owner may update, re-picture and delete that token.
- **A hidden companion stays secret in the tracker too.** Its initiative row goes only
  to its owner and the DM, and comes back for everyone when it is shown again.
- **A player sees their own hidden token** (faded), so a companion they hid can be
  clicked and shown again. The server already sent it to them; the map did not draw it.
- The right panel's tabs wrap onto a second row instead of pushing the whole panel
  sideways when there are more than fit (Companions, or a "Handouts (3)" badge).
- Fix: giving a monster token its own picture no longer deletes the monster's portrait
  files. Only a picture the token was given itself is deleted when it is replaced.
- Fix: a character made blank (no template) was renamed "Unnamed" by its first autosave.
  It now keeps its name.

## [307] — 2026-10-23 — Music files up to 250 MB

- **Sound uploads on the Playlists page now take files up to 250 MB each** (was 50 MB).
  The file goes up as itself instead of base64 inside JSON, through a new
  `POST /api/sounds/upload`, and the server writes it straight to disk as it arrives
  and stops at 250 MB. Before this, anything over about 150 MB could never have fit
  through the 200 MB JSON body limit anyway. The old JSON route still works for tabs
  that loaded the page before this release.

---

## [306] — 2026-10-22 — A handout the DM marks Fail no longer shows Success

- **Fixed: a player could go on seeing a handout's success text after the DM chose Fail.**
  Three ways it happened, all closed:
  - The character sheet and the table's right panel ignored a refresh that arrived while
    an earlier one was still loading, so a Fail landing just after a roll (or just after a
    Success tapped by mistake) never reached the screen until a reload. The refresh now
    runs once the first one finishes.
  - On the table pop-up, the console and the DM's hand-out dialog, two refreshes close
    together could answer out of order and put the earlier result back. Only the newest
    answer is used now.
  - A handout card already open on the table kept the old text, with the corrected one
    queued behind it. The open card now updates in place.
- **"Apply all suggested" no longer overrules the DM.** It worked from the list on the
  DM's screen, which could be out of date (another window, or the Handouts page while it
  was being edited), and so could turn a Fail the DM had just given into the DC's
  Success. The server now applies a suggestion only to someone still waiting on the DM.

## [305] — 2026-10-22 — The DM can buy and ask for loot from a player's sheet

- **Fixed: "Unauthorized" when the DM bought from the shop or asked for free loot on a
  player's sheet.** Those two calls sent only the character's own login, which a DM does
  not hold, so they went out with no login at all. They now send the DM's login, as the
  rest of the sheet already did.

## [304] — 2026-10-22 — Player feedback: item pictures, map labels, sliders, monster editing

- **Item pictures on the character sheet.** An item claimed or bought from the treasury
  kept its picture but nothing showed it. It now appears as a thumbnail on the Items tab
  and in the table's right panel, and full size in the item's detail window (tap it to
  enlarge).
- **Conditions sit under the token's name**, not above the token where they covered the
  square above it.
- **Bigger distance labels on the map.** The ruler and the drag distance were a fixed
  12-13px, about 6px when zoomed out. They now grow with the grid, never drop below 18px
  on screen, and have a dark outline so they read over any map.
- **Sliders fixed.** The zoom, music position and volume sliders were drawn inside a
  36px bordered input box with a thin browser bar in it. They have one proper style now,
  are wider, and get a bigger thumb on phones and tablets.
- **Maps are centred.** A map smaller than the screen sits in the middle instead of the
  top-left corner.
- **Monster edits show at once.** After saving, the Monsters page went on showing the old
  stat block until a reload. Deleting the monster on screen now clears it too.
- **Monster entries can be reordered.** Each trait, action, bonus action, reaction and
  legendary action in the monster editor has move up / move down buttons, so a
  Multiattack added last can go to the top.

## [303] — 2026-10-15 — The one-screen Android app remembers the template and UI size

- **Fixed: on a one-screen device the Android app forgot the display template and UI size
  every time it closed.** The app's pages kept them only for the open session, which the
  app loses on close. Inside the app they are now kept on the device, as on the console
  screens. No app update needed; choose them once more after this release.

## Android app 1.4 — 2026-10-15 — Closing one screen closes the app *(no frontend bump)*

- **Closing any of the app's screens closes the others too** - swiping one away in Recents,
  or leaving it with Back - and the app then stops completely, so no screen or WebView is left
  running in the background. Exit in the menu does the same.

## [302] — 2026-10-15 — Switch campaign works on the app's two console screens

- **Fixed: the Android app's "Switch campaign" did nothing on the two console screens.** It
  calls the console's login code from outside the page, which could not see it. Now it logs
  the two screens out of the campaign and shows the login form with its campaign choice (and
  "Enter as super admin" when that session is live). No app update needed.

## [301] — 2026-10-15 — A super admin enters a campaign without the login form

- **With a live super admin session, choosing a campaign no longer shows the password form.**
  The campaign list and the console login show one **Enter as super admin** button (you enter
  as that campaign's DM), with **Log in with a password instead** for a character or DM login.
  The super admin session is checked with the server first; if it has ended, the password form
  comes back with a note.

## [300] + Android app 1.3 — 2026-10-15 — Remembered login in the full app; super admin switches campaigns

- **Fixed: on a one-screen device the app forgot your login.** The campaign list has its own
  login form, which did not ask for a remembered login, and the app always opened on that list.
  Now every login form in the app asks for one, and when the app starts with a remembered login
  it goes straight into the campaign. Going back to the campaign list later still shows it.
- **The maintenance page logs you in by itself** while your super admin session is still open
  (it is kept for the browser tab, and in the app on the device; the server still ends it after
  24 hours unused). Lock ends it as before.
- **A super admin can open any campaign as its DM without the DM password**: "Open as super
  admin" on the campaign list's Dungeon Master tab, and "Enter as super admin" on the console's
  login form. Logging out of that campaign leaves the super admin session (and the maintenance
  page) logged in.
- **The app's Back menu has "Switch campaign"**: the campaign list in the full app; on the
  console screens it logs out of the campaign and shows the login form with its campaign choice.

## Android app 1.2 — 2026-10-15 — Switch between a campaign and the maintenance page *(no frontend bump)*

- **The app's Back menu has "Maintenance"**, which opens the super admin's maintenance page
  in its own window, and the maintenance window's menu has **"Back to campaign"**. Both stay
  open while you switch, so the campaign and the super admin login are kept on both sides.
  Installed by the app's own update on its next start.

## [299] — 2026-10-15 — The console app remembers your login, updates itself, and opens the whole app on one screen

- **In the Android app a login is remembered** until you log out, the super admin ends it
  (maintenance page → Active sessions, now marked *remembered*), the password changes, or
  it goes 90 days unused. Browsers keep the per-tab, 24-hour login. *(server: a session can
  now be "remembered", asked for only by the app's login forms; never for the super admin)*
- **With two screens, only the top one shows the login form.** The bottom screen says to log
  in on the top one and follows as soon as you do ("Log in here instead" if the top screen is
  not available).
- **On a one-screen device the app opens the whole RPG Play app** (campaigns, sheet, table…)
  instead of the console screens, and Back goes back a page there.
- **The app updates itself**: on start it checks `/downloads/rpg-console.json` and offers a
  newer version; one tap on Android's install screen updates it. Back menu → Check for updates.
- The maintenance page names the app's sessions "Console app · Android".
- A console screen whose session ends shows its own login form again instead of going to the
  main login page.

## [298] — 2026-10-15 — Live updates in the Android console app

- **Fixed: in the Android console app nothing live arrived**, so the DM's music
  buttons seemed to do nothing (the track only starts, and the panel only updates,
  when the server's music event comes back). The server names its live connection
  with an `https://` address; Chrome quietly turns that into `wss://`, but the
  app's WebView refuses it. Pages now always open it as `wss://` (or `ws://` over
  plain http), and a connection that cannot be opened is retried instead of
  silently given up.

## [297] — 2026-10-15 — An Android app for the two-screen console

- **New: the RPG Console Android app** (`Android/` in the repo) for two-screen
  handhelds such as the AYN Thor. One icon opens the map on the top screen and the
  info panel on the bottom one, so the two pages no longer have to be installed as
  web apps (Chrome refused the second while another app from the site was installed).
  The app reads the handheld's controller itself and gives it to the map, so the
  buttons work whichever screen was touched last; Back opens a menu with Reload,
  Server address, Open info panel and Exit. Installed by sideloading the APK.
- The console map's "Open info panel" opens the panel on the app's bottom screen when
  it runs inside the app, and the console's gamepad code also reads the app's
  controller. Nothing changes in a browser.

## [296] — 2026-10-15 — New portraits and waiting-screen changes show up live

- **A character's new portrait now appears on its tokens straight away**, on every
  screen. Uploading a portrait, choosing another picture as the portrait or deleting it
  updates every token of that character on the map. Before, the token kept the old
  picture until it was placed again - and since replacing a portrait deletes the old
  file, it often showed a broken image. A token the DM gave its own picture keeps it,
  and removing that picture now brings back the character's portrait (it used to leave
  the token blank).
- **A monster's new portrait reaches its tokens the same way**, and a hidden monster's
  token is no longer revealed to players by that update.
- **Replacing a waiting screen's image now shows the new one to players who are
  already looking at it.** The new image kept the old file name, so their pages kept
  the cached picture. The same was true of a token's own picture and a monster portrait;
  each replacement now gets a new file name.
- **The DM's waiting-screens page keeps up with changes made in another window or on
  another device**: new, renamed, re-pictured and deleted screens appear without a
  reload. It waits while you are typing in a field, so it never throws away your edit.

## [295] — 2026-10-15 — The maintenance page shows each client's template and UI size

- **Each connected client on the maintenance page now has a Template row**, e.g.
  "Metallic Chic · UI size 120%" or "Default · UI size 110% (chosen)". "Chosen" means the
  visitor picked that size; without it the size is the template's own. It updates
  while the client is connected: a page reports a change of template or size the
  moment it happens. Clients still on an older version show "not reported".
- *(server)* New `POST /api/realtime/display`. A page names its own connection by an
  id from its connection URL and must present that connection's session token, so
  nobody can relabel another visitor's connection. Display-only; it always answers 200.

## [293–294] — 2026-10-15 — Display templates on the console; the console login looks like the main one; the two screens install as two apps

- **The display templates and UI size now work on the console.** A palette button
  sits on the launcher, in the map screen's status line, in the info panel's More tab
  and on the login form. Each template recolours the console (ground, rows, text) and
  keeps its four colour meanings apart: focus, whose turn, hostile and health never
  come out looking alike. The map screen and the info panel follow one choice, change
  together, and keep it between launches. With no template the console keeps its black
  look, and a template keeps the console's own size unless a UI size is chosen.
- **The console login form now looks like the main login page**: the RPG Play mark,
  the panel, the gold Character / Dungeon Master switch and the gold Login button, with
  the screen's name and the campaign under the mark. On the Thor's short screens it
  still fits in two columns with the Login button showing.
- **The console launcher's app no longer claims the two screens.** Its manifest
  covered all of `/console/`, so on a two-screen handheld (AYN Thor) installing
  the map screen and the info panel kept landing on the same app. The launcher
  now covers only its own page, leaving the map screen (`d20`) and the info
  panel (`d20-companion`) to install as separate apps.

## [292] — 2026-10-15 — The right panel folds like the left; no "My sheet" button

- **The map screen's right panel folds to a strip** down the map's right edge,
  from its new Details header, and opens again from the strip, like the
  initiative panel. Selecting a token opens it; deselecting folds it instead of
  hiding it. View → Hide / Show right panel folds and opens it too.
- **Players open their own sheet by opening the right panel**, so the toolbar's
  "My sheet" button is gone.
- **The ✕ at the top of the right panel's sheet is gone** (fold it from its header
  instead), and the DM's edit-label and delete-token buttons now sit at the end
  of the name row instead of in a row of their own above it.
- **Names in the right panel wrap onto up to three lines** instead of being cut
  off after one, and for the DM a monster's type now sits on its own line under
  its identifier (it was in brackets after it).

---

## [289] — 2026-10-15 — The initiative panel is always there, and folds like the chat

- **The map screen's Initiative panel is always there now**, not only during
  combat. With no initiative it is folded to a thin "Initiative" strip down the
  map's left edge; opened, it says "There is no initiative yet. Roll for
  initiative."
- **It opens by itself when initiative is rolled**, and folds again when the
  tracker is cleared.
- **Click the Initiative header to fold it, the strip to open it**, the way the
  chat collapses. The initiative "!" shows on the strip too, and bulk edit opens
  the panel again. Your own choice is remembered per browser.
- **View → Hide / Show left panel** folds the panel to its strip and opens it
  again, like the header and the strip, instead of removing it completely.

---

## [286] — 2026-10-15 — UI size at the top of the template pop-up

- **UI size** is now the first row of the palette pop-up, above the templates, and
  stays in view while the template list scrolls.

---

## [285] — 2026-10-15 — Ten more display templates

- **Ten more templates** in the palette pop-up, from the next ten Visme website
  colour schemes: Lively and Inviting, Striking and Simple, Red and Lively, Artsy
  and Creative, Elegant Yet Approachable, Sleek and Futuristic, Innovative and
  Audacious, Texturized and Dynamic, Minimal Yet Warm and Vivid and Sharp. Five
  are light and five dark; like the first ten, they use 120% UI size unless
  changed and keep every text colour readable.

---

## [284] — 2026-10-15 — Headers stay on one row, with a ☰ menu on phones

- **On a phone, every page header stays on one row** at any UI size. Buttons that
  don't fit move into a **☰** menu at the end of the header, starting from the
  right. Selects, sliders and buttons that open their own pop-up stay in place.
- **The map toolbar and the character sheet's bar may use two rows on a phone**
  before anything moves into the menu.
- **The character sheet's "More" menu is gone.** Its items (Stories, Set password,
  Export, Desktop app, Log out, Delete) are buttons in the bar while they fit, and
  go into the ☰ menu when they don't, Delete first. This works at every width.
- **The map screen's toolbar never wraps onto a second row.** When it runs out of
  room it first shows icon-only buttons (Back, Move, Undo, Multi, My sheet; hover
  still names them), then hides the weather text and the campaign and user
  badges. After that a phone uses the ☰ menu, and a wider screen makes the
  toolbar itself a little smaller.
- **Map zoom floats over the map again**, in the bottom-right corner of the map
  area, and stays there when panels open, resize or pop out. It sits above
  everything drawn on the map (tokens, fog, drawings) and below panels, menus
  and dialogs.

---

## [278] — 2026-10-15 — UI size scales the whole interface; the map toolbar can hide

- **UI size** (was "Text size") in the template pop-up now scales buttons, spacing, panels and
  other sizes along with the text, so a larger size no longer squeezes words into
  boxes made for the smaller one. The ten templates (120% unless changed) grow
  the same way. Borders stay hairlines; the default look at 100% is unchanged.
- Picking a UI size closes the template pop-up, as picking a template does.
- **The map screen's toolbar can be hidden** with the ▲ at its end, leaving a thin
  "Toolbar" strip that brings it back, the way the chat collapses. Remembered per browser.
- **Map zoom moved into the toolbar** (−, slider, +, percentage), instead of a box
  floating over the map's corner.

---

## [274] — 2026-10-15 — Ten large-text display templates, and a text size choice

- **A small palette button** in the header of every page (except the handheld
  console) opens a list of templates, each with a colour preview, and switches the
  whole app between the default look and ten new templates.
- **Every new template uses bigger text**, a fifth larger throughout, and its own
  colour scheme: Metallic Chic, Deep Vintage Mood, Cool and Collected, Earthy and
  Serene, Texture and Contrast, Mechanical and Floaty, Pixel Intensity, Gradient
  Pop, Cosmic Artistry and Vibrant but Calm. Two are light, eight are dark, and
  all keep text readable on every surface.
- **Text size** at the bottom of the same pop-up: 50%, 75%, 100%, 110%, 120% or 135%, for any
  template including the default. Until one is picked, the new templates use 120%.
- Both choices are kept for the browser session and carry into a table pop-out.
  The default look is unchanged.
- With larger text, the character sheet's top bar stays on one row.
- **Stories** moved from the character sheet's top bar into its **More** menu.

---

## [269] — 2026-10-15 — The HTTPS certificate renews itself again

- The site's certificate renews automatically again, and a renewed certificate is
  picked up without restarting the server.
- The server can run as a normal user instead of root.

---

## [268] — 2026-10-15 — Security hardening

- Security hardening.

---

## [267] — 2026-10-15 — Creating characters works again

- **New character** on the character sheet saves the character again. It appeared in
  the list but was gone after a refresh, because it was never saved.
- If a character can't be created, the sheet now says so instead of showing an entry
  that isn't really there.

---

## [266] — 2026-10-12 — Treasury: a new DM screen

The DM's treasury (`/treasury.html`) is rebuilt around one table.

**One tag at a time**
- **A tag button** at the top left chooses what the table shows: one tag, "No tag", "All
  items" or "Asked for". Each tag shows its item count and a gold dot when it is on sale.
  The screen reopens on the tag you last looked at.
- **Search and the Hidden / Free loot / Shop filter** work inside the tag on show. Click a
  column heading to sort.

**Change things in the row**
- **Where it is** — Hidden, Free loot or Shop — is a three-way switch in every row.
- **Price and stock:** click the number and type. A price can be "50", "7 sp" or
  "2 pp 5 gp"; stock can be a number or ∞.
- **Identify** is a button on every unidentified row.
- **Requests** show as "2 asking" on the item; open it for Give and Decline. The Requests
  button on the top bar lists everything somebody is waiting for.

**The drawer**
- Click a row for everything else: Basics, Properties, Picture and History (who was given
  or bought it).
- **Kinds:** Weapon, Armour, Shield, Potion, Wondrous or Other. Only that kind's fields are
  shown. Potion is new; it starts with one charge.
- **Give to a character:** put an item straight into someone's inventory, with no request.
- **Duplicate** makes a hidden copy to rename.

**No Save button**
- Changes are saved as you make them. **Undo** on the top bar (or Ctrl+Z) takes back the
  last one. Identifying cannot be undone.

**The shop**
- A strip under the top bar shows open or closed and which tags are on sale; click a tag to
  add or remove it.

**Keyboard:** ↑ ↓ move, Enter open, H / L / S move the item to hidden, free loot or shop,
I identify, D duplicate, N new, T tags, / search, Esc close.

Ticking rows still brings up the bar for moving, tagging or deleting many at once; Import
and the Ledger are unchanged in what they do.

---

## [265] — 2026-10-11 — Notifications that matter pop up; HP bars go green, yellow, red

- **More notifications pop up** instead of waiting silently in the bell: damage and healing
  the DM applies to your character, a condition gained or lost, the shop opening or
  closing, and a private message. They behave like the new-day and weather notices.
- Dice rolls, table chat and "now playing" stay quiet in the bell, so a fight does not
  bury the screen.
- **Fixed: hit point bars had no yellow.** A bar went from green straight to red at half.
  It is now green down to half, yellow down to a quarter, and red below that — on tokens,
  the initiative list, the hit point panel and the hover card.

---

## [264] — 2026-10-11 — Table: spell slots you can read, and the whole spellbook

The Spells tab of the character panel on the table screen, and its pop-out window.

- **Spell slots are one row per level** with large markers and the count in words — "2 of
  4 left". A slot that can still be spent is solid and lit; a spent one is a struck-through
  ring. A level with nothing left is dimmed. Click a slot to use or restore it, as before.
- **The whole spellbook is listed,** grouped by level, not only the prepared spells.
  Unprepared spells are dimmed and marked with a hollow dot.
- **Filter: Prepared / Not prepared / All,** each with its count. It starts on Prepared and
  is remembered as you move between characters.
- **Search box** to find a spell by name.
- Clicking a spell's name still sends it to chat.

---

## [263] — 2026-10-11 — Treasury: charges, and a name for what is not yet identified

**Charges on items**
- **An item can hold charges.** Set how many in the treasury editor or on an item in a
  character's inventory, and whether a long rest refills them.
- **Use button.** An item with charges shows how many are left and a Use button — on the
  character sheet's inventory and on the table screen's Items tab. Each use takes one
  charge and says so in chat; at zero the button is off. The sheet also has Refill.
- **A long rest refills** the items set to refill, from the sheet or the table.
- Claimed and bought items arrive fully charged. Charges are carried in the character XML.

**A name for an unidentified item**
- **"Name while unidentified"** on a treasury item is what players read until you identify
  it — in the treasury, in their inventory and in the notifications about it. The real
  name stays on the server until then, and an inventory copy is marked "unidentified".
- **Copies players already hold follow it.** Add or change the name later and their
  inventory is renamed too, so nobody keeps reading the real one.
- **Identify button** in the treasury editor, on any unidentified item: one click reveals
  its real name, description and properties on every copy held.
- Leave it empty and nothing changes: players see the real name marked "(unidentified)".
- An unidentified item shows no charges, like its other properties.

**Fixed**
- Editing an inventory item no longer drops what the form does not show — where it came
  from, its picture, and whether it is still unidentified. An unidentified item that was
  edited could no longer be identified.

---

## [262] — 2026-10-11 — Calendar: find an event, look around freely, weather by itself

The DM's calendar (`/events.html`) and the players' Calendar tab.

**Finding an event**
- **Events are grouped under their day,** one line each. Click a line to open its text,
  attachments and buttons; the day the campaign is on is marked "Today".
- **Search and filters** above the list: a search box over titles, text and authors, and
  pickers for kind, who can see it (DM) and author.
- **How much to show:** Day, Month, Upcoming (from the campaign date on) or All.
- **Click a day in the grid to see that day.** Click it again for the whole month. Adding
  an event or journal uses the day on show.

**Looking around without moving the campaign**
- **The calendar has its own controls** — previous day, next day, Today and, for the DM,
  "Go to…" any date. None of them change the campaign date.
- **The top bar is the campaign date only,** and says so: "Back a day", "Advance day",
  "Set campaign date…".

**Weather**
- **A day gets its weather by itself** when the campaign date moves onto it. Days that
  are jumped over get none, and a day that already has weather keeps it.
- **The DM is told the details** (every value with its roll); **players are told what the
  day is like** in words — cold, wind, rain or snow, and what it means for travel.
- **The weather window shows the day first.** The base temperature, the dice ranges and
  the fields for setting a day by hand are under "Edit details".
- The weather tip on a calendar day now includes the description.

---

## [261] — 2026-10-11 — Table: easier to get around, quicker in a fight

Sixteen ease-of-use changes to the table screen (`/table.html`). The console is unchanged,
apart from the drag distance, which it shares.

**Getting around the map**
- **The mouse wheel zooms,** and it zooms where the pointer is instead of sliding the map
  toward its top-left corner. The slider and the + / − buttons now zoom about the middle
  of the view. Shift + wheel scrolls sideways.
- **Pan from any tool:** hold Space and drag, or drag with the middle mouse button.
- **Touch:** pinch to zoom, hold a token to drag it, and the ruler, draw and multi-select
  tools work with a finger. One-finger panning is as before.
- **The map follows the turn.** When the turn passes to a token that is off screen, the map
  glides to it. It does not select the token or change the side panel. Switch it off under
  View → Follow the turn.

**Keyboard**
- **A key for each tool:** V move, H pan, R ruler, P ping, D draw, M multi-select (DM).
  Each tool's tooltip names its key.
- **N and B** move to the next and the previous turn (DM, while a fight is running).
- **Ctrl + Z** undoes the last token move. Arrow keys already moved the selected token.
- **?** opens a sheet listing every shortcut (also under View).

**Toolbar**
- **One View menu** replaces five icon buttons: show/hide for both panels and the three
  pop-outs, plus the new switches.
- **Dice settings sit behind one button** next to the dice roller. It shows the roll mode
  in force (Ask / Normal / Adv / Dis) and turns green or red while advantage or
  disadvantage is left on. The animation switch is in the same place.
- **A hint over the map** says what the current tool does, and what you can do with the
  selected token. Switch it off under View → Tool hints.
- **The table remembers** your zoom, your tool, and which panels and the chat were open.

**Tokens**
- **Right-click a token** for damage and healing, conditions, hide/show, roll initiative,
  details and remove. Players get the menu on their own token, without the DM's actions.
- **Type a number with a token selected** to damage it: `7` then Enter takes 7, `+7` heals 7.
- **Hover a token** for a summary card: HP, AC, speed (or movement used this turn) and
  conditions. Players see a monster's name and conditions only, as before.
- **Dragging a token shows the distance** outside a fight too, with a line back to where it
  started. It turns amber past the creature's speed; in a fight it still counts the turn's
  movement down and turns red when overspent.

## [260] — 2026-10-11 — Console: follow the turn; the DM moves any token

- **When the turn changes, the console goes to that token.** The map slides to it, and for
  the DM (and for the player whose token it is) it becomes the selected token on both
  screens, ready to move. The info panel stays on the tab you were on.
- **The DM can move any token with the arrows or the stick at any time,** not only on
  that token's turn. Players still move their own token on its turn.

## [259] — 2026-10-11 — Console: choose your gamepad buttons

- **Every gamepad button can be re-assigned.** The More tab lists each action with the
  button it is on; press Change, then the button you want. If that button was doing
  something else, the two swap. The choice is remembered on the device and used by both
  screens; one button puts everything back to the standard layout.
- The button hints on both screens show the buttons as you have set them.

## [258] — 2026-10-11 — Console: music controls for the DM

- **The DM's music controls on the info panel are the console's own:** playlist, track
  list, Play or Pause, Previous, Next, Stop, repeat, and the volume everyone hears. They
  replace the framed player, which the gamepad could not reach into and which kept the
  main app's look.

## [257] — 2026-10-11 — Console: the map screen's dialogs in the console design

- **Add token, the dice roller, monster info and the confirm box** on the console's map
  screen now use the console design: black and square, the console typeface, and controls
  large enough for a finger. They fit a short screen and scroll inside themselves.
- **The draw options strip, the toast and the notification list** on the map screen
  follow the same design.

## [256] — 2026-10-11 — Console: live pop-ups on the map, initiative rolls

- **A picture the DM shows everyone now appears on the console's map screen.** It was
  missing there, so the reveal silently did nothing. The "Loading the map" notice is back
  as well.
- **A player can roll their own initiative from the info panel.** The Turn tab offers
  *Roll my initiative* (with the sheet's bonus) until they are in the order, and a re-roll
  until the fight starts.
- **Initiative rolled by the DM on the console now includes the bonus:** Dexterity (and
  proficiency or a flat bonus, where the stat block has one) for a monster, the sheet's
  initiative for a character. It used to be a bare d20. The panel shows the result.

## [255] — 2026-10-11 — Console login fits the screen again

- **The console's Log in button is back on screen** on a short, wide display. Adding the
  campaign choice in v254 had pushed it below the fold; the title now sits beside the
  campaign field and the form is a little more compact.

## [254] — 2026-10-11 — Console: choose a campaign at login, initiative fixes

- **The console login lets you choose the campaign** when the server hosts more than one.
  The character list follows the choice, and the launcher shows which campaign you are in.
- **Starting initiative no longer fails silently.** If nobody has rolled yet the panel says
  so; any other refusal is shown as well.
- **The DM's Table tab has the initiative controls too** (Start or End, Previous, Next
  turn), and a button that rolls initiative for every monster that has no roll yet.

## [253] — 2026-10-11 — Console: the full character sheet

The last of the features the console was missing. For a player character the info panel's
Token tab now has four parts beside Health, matching the table screen's right panel:

- **Skills:** ability checks, saving throws and all eighteen skills, each one tap to roll,
  with proficiency bonus, passive Perception and spell save DC shown.
- **Combat:** attacks and damage, then the character's actions, bonus actions, reactions
  and others, including action spells. Limited uses are boxes to tap, with Short rest and
  Long rest to bring them back.
- **Spells:** spell slots to spend and restore, and prepared spells by level. Tapping a
  spell or an action posts its description to chat.
- **Items:** tap to wear or take off; armour class and everything else an item changes
  are recalculated.
- The sheet on the console updates by itself when the character is edited elsewhere.

## [252] — 2026-10-10 — Console: handouts

- **The info panel has a Handouts tab.** A player sees the handouts their character holds,
  examines the ones that need a check, and reads the result once the DM has called it. The
  tab is marked while something is waiting.
- **The DM runs a handout from the same tab:** pick one, choose who gets it, watch the
  checks come in, and call each a success or a failure (or accept what the DC suggests,
  ask for another roll, or take the handout back).
- A handout notification opens this tab.

## [251] — 2026-10-10 — Console: notifications

- **The info panel has the notification bell**, at the end of its tab bar, with the unread
  count. Alerts pop up and chime there: your turn, combat started, loot, handouts.
- **Opening a notification on the console goes to the matching tab** (Turn, Chat, Token)
  instead of leaving the console for another page.
- **The map screen shows the unread count** on its status line. It stays silent while the
  info panel is connected, so one event does not chime twice on the same device.

## [250] — 2026-10-10 — Console: weather, the shared music player, stat block

The first of the features the console was missing.

- **Today's weather is on the map screen's status line** once the DM has set it for the
  current date. Tap it for the details.
- **The info panel uses the same music player as the rest of the app.** The DM opens the
  full player from the More tab. Everyone gets a volume control for their own device, and
  two open screens no longer risk playing the same track twice.
- **Pictures in the info panel's chat open full screen** when tapped.
- Fixed: a monster's stat block being updated while its Info window was open raised an
  error on the console map.

## [249] — 2026-10-10 — Console redesign, step 4: gamepad

The console can be driven with the handheld's buttons and sticks. It does not matter which
of the two screens the device gives its buttons to; each screen passes on what belongs to
the other.

- **Info panel:** the D-pad moves a blue highlight between buttons and rows, A presses it,
  B goes back, L1/R1 change tab, Y opens the dice. X runs the turn action (Next turn, End
  my turn or Start initiative) and has to be pressed twice.
- **Map:** the left stick moves the selected token, the right stick slides the map, L2/R2
  zoom, Start opens Tools, Select undoes the last move.
- **A token picked on the info panel is now selected on the map as well**, so it can be
  moved straight away.
- The More tab lists the buttons. Button hints appear on both screens once a gamepad has
  been used.
- A keyboard works too, for testing on a PC: `[` `]` tabs, WASD move, IJKL slide, `-` `=`
  zoom, T tools, U undo, X turn, Y dice, Esc back.

## [248] — 2026-10-10 — Console redesign, step 3: the map screen

The frame around the console's map is rebuilt in the new design. The map, its tokens and
its dialogs are unchanged.

- **A thin status line replaces the toolbar:** whose turn it is, the tool in use, the zoom
  level, and whether the info panel is connected.
- **The tools moved into a Tools drawer** opened from the status line: Select, Move, Pan,
  Ruler, Ping, Draw, zoom, and for the DM Add token and Remove all tokens.
- **A command line under the map** says what the current tool does and holds the arrows
  that move the selected token.
- **Undo move is now on the console map** too; it was only on the normal table screen.
- The map leaves more room: two lines of frame instead of a toolbar that wrapped onto
  several rows on a small screen.

## [247] — 2026-10-10 — Console redesign, step 2: the info panel

The info panel (the console's bottom screen) is rebuilt in the new design. Everything it
could do before is still there; where it lives has changed.

- **Five tabs instead of seven:** Turn, Token, Chat, Table (DM only) and More.
- **Turn** shows the initiative order with each combatant's health, and a line about you:
  your character, your hit points, and whether it is your turn. The turn buttons sit in a
  bar at the bottom. A player gets an **End my turn** button while it is their turn.
- **Token** is everything about the selected token, in up to four parts: Health (damage,
  healing, conditions), Rolls, Stat block and Manage. The old HP, Actions and Monster tabs
  are folded into it. A player's own token is selected when the panel opens.
- **Table** (DM) has the map picker, every token with its health, fog regions and hidden
  items. **More** has the music controls and Log out.
- **Questions are asked on the panel itself**, not in a browser pop-up, before deleting a
  token, removing all tokens, loading a map, removing someone from initiative, or ending
  initiative.
- Condition buttons show the full name instead of a three-letter code.

## [246] — 2026-10-10 — Console redesign, step 1: new login and launcher

The console screens (the two-screen mode for the AYN Thor handheld) are being rebuilt in a
new look of their own. This is the first of several releases; the map and the info panel
themselves still look as before.

- **One login form for all three console pages**, in the new design. On the Thor's short,
  wide screens the form is laid out in two columns, so the Log in button is reachable
  without scrolling.
- **The console launcher is redesigned**, and now offers the map screen to players as well
  as the DM.
- **New Device check page** (`/console/probe.html`, also linked from the launcher): shows
  the screen size, pixel ratio and gamepad buttons exactly as the browser reports them.

## [245] — 2026-10-10 — Token names keep pace with the token

- **Token names on the map are no longer tiny beside big tokens.** The name, the
  controller badge, the condition tags and the HP bar now grow with the map's grid size
  and with the creature's size (a 4-cell creature gets a name twice as tall, not four
  times). A map on the default 50px grid looks exactly as before.
- **A long name that wraps now grows downward**, away from the token, instead of climbing
  up over the HP bar.

## [244] — 2026-09-27 — Installs list only where reports are collected

- **The Installs section is gone from the maintenance page** on every server except the
  licensor's. It used to show an empty table with setup instructions.
- *(no frontend bump)* Receiving install reports now needs a secret key; only a scrypt
  hash of it is in the code.

## [243] — 2026-09-27 — Install reporting

Each install now tells the licensor it exists, so installs outside the non-commercial
licence can be spotted. Documented in the README under "Install reporting".

- **Servers send an anonymous install report** a minute after start and then daily: a
  random install id, the release number, Node/OS, counts of campaigns, characters and
  accounts active in the last 7 days, and up to five host names. No names or content.
  Announced in the startup log; `TELEMETRY=off` in `.env` turns it off.
- **The maintenance page has an Installs list** — kind, host, version, counts, first and
  last seen, address. It fills only on the licensor's server.
- **Desktop 1.0.4** reports at launch, at most once a day (install id, version, OS,
  server host), and has a Settings switch to turn it off.

## [242] — 2026-09-27 — Spell levels on the Spells tab

- **The spell level now shows in full** in the Cantrips & Prepared Spells list. Its box
  was too narrow for the number to be seen.
- **Spell slots go up to 9th level.** The Spell Slots card only had levels 1–6, so a
  high-level caster could not record 7th–9th level slots. The character XML export and
  the character-creator import now include levels 7–9 as well; a full caster made from
  the creator import gets the right high-level slots.

---

## [241] — 2026-09-27 — Security hardening

- Names, notes and numbers from character sheets, monster stat blocks and shop
  records are now always shown as plain text on every screen.
- A shop purchase must be for a whole number of items (1–1000).
- Fixed: an ability score, armour class or bonus of **0** sometimes showed as blank.
- Fixed: the monster import message showed icon code instead of the check-mark icon.

---

## [240] — 2026-09-27 — Security hardening

- Posting to chat, rolling the 3D dice, drawing on the map, pinging, and moving to the
  next or previous turn now require a login (the DM or any character of the campaign).
  **A page that is not logged in can still be viewed, but can no longer post, roll or
  draw.**
- Prepared maps can only be opened by the DM.

---

## [239] — 2026-09-26 — WebM videos in Stories

- Story panels now accept **WebM** videos as well as MP4, with the same 500 MB limit.
  Each file is checked to make sure it really is the format it claims to be.

---

## [238] — 2026-09-26 — Videos in Stories

A story panel can now hold an MP4 video instead of an image.

- **Upload an MP4 of up to 500 MB** to any panel in the story editor. The panel shows the
  upload's progress, and the page asks before you leave while an upload is running.
- **Videos play in place** in the story viewer, in both grid and strip layouts, with
  their own controls and fullscreen button. Only the first frame loads until you press play.
- **A video panel can be the story's cover** on the Stories list, where it shows its first frame.
- Replacing or removing a panel's video, or deleting the panel, also deletes the file.
- The offline cache now skips video and audio files.
- *(no frontend bump)* The server now allows up to an hour to receive a request, so a
  large video upload over a slow connection isn't cut off. This needs a server restart.
- *(no frontend bump)* Fixed: a video upload could stop the server just as it
  finished. The video is now saved and the upload completes normally.

---

## [237] — 2026-09-26 — Live updates need a login

- The live connection that keeps every page up to date now requires a login, and is
  closed when a session ends. **A tab that is not logged in — for example a table left
  open as a display screen — still loads, but no longer updates by itself.**
- Hidden tokens, DM-only rolls, notifications and private messages are now delivered
  only to the people meant to see them.
- Monsters lined up before combat stay off the players' initiative list until combat
  starts.
- The two console screens now pair only with each other (the same login in the same
  campaign), so two tables using consoles at once no longer interfere.
- Security hardening.

## [236] — 2026-09-26 — The AI DM is retired

- The AI DM is removed from the app: its button on the character sheet is gone and its
  pages no longer load. Its code is kept, unchanged, in `retired/aiDM/` at the top of the
  repository, outside the deployed application.
- Existing AI DM sessions are not deleted — each campaign's `aiDM.db` stays on disk and
  is still included in the raw database backup.

**On the production server:** uploading does not remove the old `Application/aiDM/`
folder. It is no longer used; delete it by hand when convenient (keep `aiDM/aiDM.db` if
you want the pre-campaigns rollback copy).

## [235] — 2026-09-26 — Stories work again

- **The Stories pages work again.** v233 left them unable to load or save anything. The
  Stories password now logs you in properly, and a tab already logged in elsewhere goes
  straight in. **Do not deploy v233 without this release.**
- Restoring a single-monster export, or an old shop or loot backup, failed with an error.
  Fixed.
- Backup restore and export are stricter about the files they will read and write.
- Formatted chat messages (spell cards, group rolls) are cleaned before they are shown;
  spell links lose their two small icons as a result.
- Security hardening.

## [234] — 2026-09-26 — Private messages in chat

Every chat box — the table, the character sheet, the DM panel and both console
screens — now has a recipient picker next to the input. Leave it on **Everyone** and
chat works exactly as before; pick the DM or another character and the message goes to
them alone, shown with a lock and a coloured edge.

- **Who can read one:** the sender, the recipient and the DM. The DM reads players'
  messages to each other too, by the table's choice, but is not notified about each
  one — only the recipient gets a bell entry.
- **The picker goes back to Everyone after each private message**, so nobody keeps
  whispering when they think they are talking to the room, or the other way round.
- Sending a private message needs a login. Ordinary messages and dice rolls are
  unchanged.
- Chat history on every page now includes the private messages addressed to you, so
  they are still there after a reload.

## [233] — 2026-09-26 — Security fixes, and the console table screen starts fully

- **Creating a character is now the DM's job.** A new player still needs no account
  beforehand: the DM adds the character, and the player sets their own password on first
  login.
- **Sharing an image in chat needs a login**, and a player's image is always posted under
  their own character's name. The DM can still post as the selected token.
- **The console table screen was losing half its startup** — chat drag-and-drop,
  resizable panels, draggable windows and the chat history did not load there. Fixed.
- Security hardening.

## [232] — 2026-09-26 — The campaign login is visible again on the picker

Selecting a campaign showed its name, description and stats but not the login form
beside them: the campaign list stretched across the whole window and pushed the detail
pane, login and all, off the right edge. It affected every window size, and it started
when a campaign with a long description was added.

The list pane is a flex item sized `flex:0 0 380px`, but a flex item cannot shrink below
its min-content width unless it is given `min-width:0`, and the description line inside
each card is `white-space:nowrap`. One 279-character description therefore demanded a
single 1400px line, the pane grew to 1508px to hold it, and the detail pane was left
with 52px off the edge of the screen. Both panes now set `min-width:0`, so the pane
keeps its 380px and the description ellipsises as it was always meant to.

The handouts screen is built from the same master-detail pair and had the same latent
bug waiting on a long enough handout title, so it is fixed there too.

## [231] — 2026-09-12 — A notification no longer drags the window you were reading

Fixes a regression in v230. In the desktop app, clicking a notification whose screen
was already open focused that window — and navigated the window you clicked from as
well, so you lost the page you were on. When the screen was not already open, nothing
was wrong.

The desktop client answers `window.open` with null whenever its main process handled
the request itself, which is what v230 taught it to do when it reuses an open window.
The web page read that null as "the popup was blocked" and fell back to navigating
itself. There are no blocked popups in the desktop app, so null there now means
"already dealt with" and the fallback is skipped.

Web-only — **no desktop rebuild needed**, the client loads this file from the server.

### Desktop client 1.0.2 *(desktop only — no frontend bump)*

**A shortcut no longer opens a screen you already have.** If the music window had
been opened by clicking a notification, Ctrl+Alt+M opened a second one — and the
same went for the table, the character sheet and every other screen with a shortcut,
menu entry or tray entry.

Windows the page opens and windows a role opens lived in two separate registries, and
"is this screen already open?" only ever consulted the first. Both are now consulted,
and the question is answered from the screen a window was **opened for** rather than
the URL it currently shows — an expired session parks every window on the login page,
and matching live URLs there would raise someone's login window when you asked for the
table.

Needs a fresh download; there is no auto-update.

- Covered by a new end-to-end test that drives a real Electron with real windows
  against a real server (`Desktop/test/e2e-window-reuse.js`, `npm run test:e2e`). It
  fails without the fix and passes with it, checking both halves: the target already
  open, and not.

## [230] — 2026-09-12 — One connection per page, and ending a session from maintenance

Three bugs behind the same symptom — the maintenance page showing the same person
on the same page twice — plus a way to sign someone out.

**End a session (new).** The maintenance page now lists everyone signed in: who they
are, which campaign, when they signed in, when they were last seen, their address and
browser. **End session** signs that browser out; it finds out at its next request.
**End all sessions** does it to everyone but you. Every ending is written to the login
activity log. A lockout stops someone getting in — this throws out someone already in,
for a lost phone or a shared password. Your own session is marked *(you)* and can only
be ended with Lock.

**Fixes**

- Four pages held **two** WebSockets each — events, monsters, map prep and the music
  library. Each has a notification bell that asks for a connection, and each also
  opened its own, so they were listed twice and handled every event twice.
  `connectRealtime()` now serves the second and later callers from the first
  connection.
- A client that vanished without closing cleanly — a laptop that sleeps, a phone that
  loses signal, a window killed outright — stayed in the list until the operating
  system gave up on the socket, which could be hours, while its reconnect appeared
  alongside it. The server now pings every 30 seconds and drops anyone who does not
  answer, so a dead row is gone within about a minute.
- **Desktop client:** clicking a notification opened another window even when that
  screen was already open, and each new window made its own connection. Electron does
  not implement the browser's rule that `window.open` with a name reuses the window of
  that name; it does now, and an already-open screen is brought forward instead.
  *(Needs a desktop rebuild — the web fixes above reach the desktop app without one.)*

## [229] — 2026-09-12 — The character sheet's More menu opens on a phone

On a narrow screen the character-sheet toolbar wraps, and the More button can end up
in the middle of a row or alone at the left of one. The menu was pinned to the
button's right edge, so from there it opened off the left side of the screen and
looked like nothing had happened when you tapped it.

- The menu now hangs off the toolbar rather than off the button, so it stays on
  screen wherever the button has wrapped to. Where the button is last in its row —
  every desktop layout — it lands exactly where it always did.
- On a phone the menu spans the full width of the toolbar, and scrolls instead of
  growing taller than the screen.

## [228] — 2026-09-11 — See and lift login lockouts; login activity in pages

The maintenance page now lists every address that is locked out of logging in, and
can lift a lock early — so a player who mistyped five times does not have to sit out
the timer. Its login activity now pages back through the whole 30-day log.

*(v227 only ever ran on the local test server; this entry covers it.)*

- **Blocked addresses** section: the address, what is blocked (the whole address,
  or one account such as "Aliyr in For the Glory of Amn" or "DM of …"), a live
  countdown, how many times it has been locked, the wrong attempts (first and last
  on hover) and the browser last used from there.
- **Unblock** lifts that one account's lock; **Unblock address** lifts every lock on
  the address. Either way the next mistake starts again at one minute. Every
  unblock shows up in Login activity as "Unblocked by admin".
- Locks still lift by themselves when they run out, and all at once on a server
  restart.
- **Login activity comes in pages** — 25, 50 or 100 at a time, remembered — so the
  whole 30-day log can be read, not just the newest 200. The first page keeps
  refreshing itself; older pages hold still so rows do not move while you read.

---

## [226] — 2026-09-11 — A maths problem on every login, and real login sessions

Every form that asks for a password now also asks a small sum, drawn as a
picture. And logging in now gives the browser a session key: your password is no
longer kept in the browser or sent with every click, so the login form is the only
place a password is ever checked — behind the sum and a lockout.

**Everyone logs in once more after this update.** Tabs that were open before it
still hold the old password, which no longer opens anything; they go to the login
page by themselves.

- **Maths captcha** on every password form: the login page, the campaign picker
  (log in, create, settings, delete), the three console screens, the DM panel,
  Treasury, Monsters, Map Prep, Calendar, Playlists, the maintenance page, the
  Stories pages, the AI DM and the sheet's unlock screen. One sum per attempt; a
  wrong answer brings a new one. Built in-house — no captcha service, nothing new
  installed.
- **Lockout.** Five wrong passwords for one account from one address lock it for
  a minute, doubling each time up to 30 minutes; one player mistyping does not
  lock out the rest of the table. 25 wrong from one address, across accounts,
  lock that address.
- **The DM is told** when one account collects five wrong passwords, and when a
  character's password is set, changed or removed.
- **Sessions** last a day unused and a week at most. Logging out ends the session
  on the server too. Changing a character's password logs that character out
  everywhere else; changing the DM password logs every DM session out.
- Choosing the first password for an unclaimed character follows straight on from
  the login form's sum — it can no longer be done by a script.
- The two console screens share a login only when they run on the **same
  device**; a screen on another device logs in on its own. The old way passed the
  whole session through a relay anyone could listen to.
- **Maintenance page:** the admin password plus the sum, and a new **Login
  activity** list covering every campaign for 30 days.
- *(no frontend bump)* Server hardening in the same release: security headers on
  every response; anonymous requests limited to 1 MB (uploads by a logged-in user
  still up to 200 MB); password checks no longer freeze the server while they
  run; **no built-in admin password** — without `MASTER_PASSWORD` in `.env` the
  admin features are switched off; the campaign cookie is marked Secure over
  HTTPS.

---

## [225] — 2026-09-10 — A player can change their own password again

Opening Set Password while signed in as a character showed only the new-password
box, with no way to enter the current one — so the change was always refused. It
worked correctly for the DM, which is the tell: only the DM path recorded whether
a character already had a password, so for a player that fact was simply unknown
and the modal assumed there was none. The rejection then focused a field that was
not on screen.

A character session now looks that up for itself, so the modal asks for the current
password and the change goes through.

---

## [224] — 2026-09-10 — Initiative tracker and monster table off the DM panel

The DM panel no longer carries the Initiative Tracker card or the Monsters stat
table. Both duplicated what the table screen already does, which is where combat is
actually run; the monster table existed mainly for its "+ Init" button, and
monsters are still managed on the Monsters page.

The panel now goes straight from the navigation cards to Share Media to Chat and
the chat log. Nothing else moved.

---

## [223] — 2026-09-10 — Both backup archives follow the ticked sections

The images archive used to ignore the section ticks and always take every file in
the campaign. Now both downloads follow the same selection, so a records archive
and an images archive taken from one set of ticks describe exactly the same thing —
and backing up one section no longer means downloading all the media.

On a real campaign: ticking Waiting screens and Handouts gives 833 B of records and
482 KB of images, where the images archive was previously 270 MB regardless.
Sections that have no files of their own (Chat log is text; its pictures belong to
Chat media) simply contribute nothing.

---

## [222] — 2026-09-10 — A parked table no longer blanks everyone's map; backups cover the rest of the campaign

**The map that would not load**

Loading a prepared map to the table showed nothing, while the same map displayed
fine in Map Prep. The cause was not the map: a campaign parked on a waiting screen
closed the table-map file for **every** campaign, not just its own. Every campaign
wrote to one shared `table-map.<ext>`, so the guard that hides a parked table's map
could not tell whose request it was and had to refuse them all.

Each campaign's table map now has its own file, and the guard refuses only the
campaign that is actually parked. Existing maps are moved to their own copy on
first start. This also settles two older faults in the same place: two campaigns
could overwrite each other's table map, and deleting one campaign's map deleted
the other's file.

**Uploads are now filed per campaign**

New uploads go to `uploads/<campaign>/…` instead of one shared folder. Existing
files are left exactly where they are and keep working — nothing needs moving.

Deleting a campaign removes its databases and **keeps its uploaded images and
audio**. Those are the part that cannot be regenerated; an unwanted folder is easy
to remove by hand, a deleted one is not.

**Six more sections can be backed up**

The backup covered characters, monsters, treasury and maps. It now also covers:

- **Waiting screens** — the park pages, their captions and images
- **Handouts** — prompts, both reveals with their images, and who has seen what
- **Events** — the event log, the calendar, and the weather history
- **Music** — playlists and the sound library, with the audio in the media archive
- **Chat log** — the message history
- **Treasury requests** — pending player claims, restored with the treasury

**Restoring a map no longer loses its tokens**

Prepared tokens were missing from the restore's insert, so restoring a maps backup
silently dropped every token placed on every prepared map. Verified fixed against a
real campaign: 4, 2 and 13 tokens restored where all were previously lost.

**Also**
- Test suite 1003 → 1025 across 36 files.

---

## [219] — 2026-09-10 — Backup modal shows only the archives and the raw DB

The per-part JSON download is gone from the backup modal. It was superseded by the
records archive in the previous release and only made the dialog ambiguous — two
ways to take the same backup, one of which is the memory-hungry one.

The modal now offers three downloads and nothing else: **Records** (the ticked
sections, as one `.tar.gz`), **Images**, and **Raw Database Files**. The section
checkboxes now clearly belong to the records archive, and the raw-DB note points at
the images archive as its companion rather than saying media is missing.

The `GET /api/admin/backup?part=` endpoint is still served, and Import still
restores the `.json` files it produces — backups taken before the archives existed
keep working exactly as they did.

---

## [218] — 2026-09-10 — Backups that stream, in two archives

**Why downloading maps could kill the server**

The maps backup built one JSON object containing every image as base64, entirely
in memory, before sending a byte. On a real campaign that was 47 MB of images
becoming 64 MB of base64 inside an 80 MB JSON string — held several times over
between the array, `JSON.stringify` and the socket. Measured peak memory: **37 MB
→ 222 MB**. A server with a smaller heap than the dev machine simply dies.

Two things made it worse than it looked. The maps part quietly included **every
image ever posted in chat** (45 of 57 media rows), so it grew without bound. And
older character media is stored as a `data:` URL *inside the database column* —
another 32 MB of base64 that was being copied straight through.

**The new download: two archives, built and streamed on the server**

- **Records** (`.tar.gz`) — the selected sections as one JSON file each, with no
  images inside. Each part is written out incrementally, so no whole part is ever
  assembled in memory. For the campaign above this is **83 KB**, down from ~136 MB
  across the old per-part files.
- **Images** (`.tar.gz`) — every picture, portrait, map and shared file, each as a
  real file copied through as raw bytes. No base64 anywhere, so it is a third
  smaller than the equivalent JSON, and the records archive stays tiny.

Peak memory for the whole cycle now: **40 MB** for records, **74 MB** for images
(against 222 MB before), and **51 MB** to restore a 106 MB archive.

**Restoring**

Import accepts either archive — drop the `.tar.gz` in and the server works out
which it is from the entries themselves. The upload is consumed as a stream and
image bytes go straight to disk, so nothing large is buffered on either side.
Restoring both archives reproduces a campaign exactly: verified table by table
against the source, every row matching.

Restoring an archive also migrates legacy inline `data:` images into real files,
which shrinks the database.

**Also**
- **Chat media is now its own backup section**, unticked by default, instead of
  riding along inside Maps. A maps backup is small and fast again.
- The existing per-part JSON download and JSON import are unchanged and still
  work, so files you already have keep restoring exactly as before.
- Backups are named after the campaign they came from.
- Test suite 960 → 977 across 34 files, including a round-trip test that pins the
  tar writer and reader against each other across split chunk boundaries.

**Still outstanding:** the raw SQLite `.tar.gz` remains database-only — the images
archive is now the companion to it, but the two are separate downloads. Map export
from the Map Prep screen still builds the image in browser memory
(`goals/fix_map_export_memory.md`).

---

## [217] — 2026-09-10 — Backup, export and import repairs

An audit of every backup/export/import path found six ways data was being lost or
misreported. All six are fixed. No file format changed: everything exported before
this release still imports, and the new fields are additive.

**The raw database backup was the wrong database entirely**
- `/api/admin/db-backup` read the SQLite files from the application folder — the
  location they lived in *before* campaigns became multi-tenant. Every campaign
  therefore downloaded the same untouched copy of the original single-tenant
  database, byte-identical no matter which campaign you were in, and weeks stale.
- Measured against the live data at the time: 23 tables instead of 29 (missing
  handouts, handout recipients, treasury requests, notifications, notification
  recipients and waiting screens outright) and 32 treasury rows instead of 34.
- It now reads the requesting campaign's own directory, and the download is named
  after the campaign so two campaigns' backups cannot be confused.

**A monster exported from the app could not be imported back**
- Export wraps the stored row; import assumed every entry was a raw stat block, so
  re-importing an export stored the wrapper *as* the stat block. The monster came
  back with its name and CR but no actions, no HP, no AC — the real stat block
  stranded inside a nested field nothing reads.
- Import now recognises both shapes. Portraits survive too (they were dropped
  before), written under the new monster's own id so deleting either copy cannot
  take the other's image with it.

**Imported loot vanished**
- `/api/loot/import` wrote to the retired `loot_items` table, which is only read by
  the one-time migration that folds it into the treasury — and that migration only
  runs while the treasury is still empty. In any campaign that had ever held
  treasury data, imported loot was invisible on the Treasury screen and absent from
  every backup. It now imports into the treasury directly.

**Character XML**
- Speed grew on every export/import round trip. The export wrote only the computed
  total, so re-importing treated that total as the base and added the bonus again:
  a 30 ft character with a +10 bonus went 40 → 50 → 60 → 70 across three cycles.
  The base is now exported in its own right; older files still fall back to the
  previous behaviour.
- An item's **value** was dropped entirely on export. A non-armour item also came
  back marked as light armour, and a weapon's magic bonus came back as text rather
  than a number.

**Prepared maps**
- Exporting a map and importing it discarded every placed token. Tokens now travel
  with the map, hidden ones included. A map file exported before this release
  imports exactly as it does today.

**Also**
- Test suite 925 → 960 across 33 files. The new import tests were checked against
  the old code first: 9 of the 26 fail there, so they genuinely pin the bugs.

---

## [216] — 2026-09-10 — Multiple damage types on one attack

**A weapon can now deal several typed damages, rolled together with one click**
- The Damage/Type field takes a comma-separated list — `1d6 piercing, 2d8 fire`. One
  click rolls every part, and each part's dice, type and subtotal are reported
  separately alongside the grand total.
- A part with no type is shown as **generic**, so an untyped roll still lines up with
  the typed ones instead of being a special case.
- Flat amounts are allowed as a part (`1d4 fire, 5 cold`), as are per-part modifiers
  (`1d8+3 slashing, 1d6 radiant`).
- The 3D dice overlay grew a grouped mode: one column per damage type, each captioned
  with the type and its own subtotal, with the grand total underneath. Mixed dice
  (a d6 next to two d8s) roll in a single overlay rather than several in a row.
- The ability and magic bonus lands on the **first** part only — a flaming sword adds
  Strength to its slashing, not to its fire.

**In chat**
- `/dmg 1d6 piercing, 2d8 fire` (alias `/damage`) rolls typed damage from the chat box
  on the table, the character sheet and the DM panel.
- `/r` also accepts a comma-separated list — `/r 1d6 piercing, 2d8 fire`. Its existing
  behaviour is untouched: trailing words after a single dice expression are still a
  label, so `/r 2d6 Sneak Attack` labels the roll exactly as before.
- Roll messages show the per-type breakdown as its own row per part. Messages logged
  before this release render exactly as they did.

**Monster stat blocks**
- An attack reading "…piercing damage **plus** 3 (1d6) fire damage" now rolls both.
  Only the first `{@damage}` tag was ever read, so the second type was silently
  dropped on every multi-type monster attack.
- Versatile weapons are excluded from that: a second tag introduced by "or" is the
  two-handed *alternative*, not extra damage, and must not stack.

**Also**
- `usedIdx` is now relayed by `/api/dice/broadcast`. The clients already read it, but
  the server never passed it on, so advantage/disadvantage rolls did not dim the
  unused die on anyone's screen but the roller's.
- `dm.html` now loads the shared `dice-engine.js` instead of dm.js keeping its own
  copy of `parseDiceCommand`.
- Test suite 866 → 925 across 32 files.

---

## [215] — 2026-09-10 — One modal style everywhere, DM logout, stacked map layers

**Modal chrome is now defined once, in `base.css`**
- `.ct` — the modal title — had drifted into three different looks: the display-font
  header on dm/index, a near-white `--bone` bar with dark centred 11px system-font text
  on loot/merchant/monsters/treasury, and a `--slate-hi` bar that still carried `--ink`
  text on the table screen, which was dark navy on dark navy and barely legible.
- Modal borders had drifted the same way: a 1px `--bone` hairline (near-white) ringing
  a dark panel on six stylesheets and seven inline styles, against `--rule-hi`
  elsewhere. `--rule-hi` is the token that means "the edge of something raised", so
  that is what a modal gets. The map context menu had its own hardcoded blue
  `rgba(140,158,255,.4)` border; it uses the token now too. One inline border pointed
  at `--bdr`, which is not a defined token at all — that declaration was being dropped
  entirely by the browser.
- Page stylesheets now set only a modal's *size*; colour and type come from `base.css`.
  Ad-hoc header classes (`.modal-hdr`, `.dlg-hdr`, `.ho-mo-hdr`, `.cal-modal-title`)
  are styled alongside `.ct`, so a dialog written on any page starts out matching.
  `.ct-row` adds the flex row for headers carrying a close button; `.lt-modal-title` is
  for a title inside an already-padded box, which must not grow its own bar.

**DM panel — Logout**
- The DM panel had no way out; the button now sits beside Refresh and clears every key
  a session is rebuilt from (`rpgSession`, `dmMasterPw`, `tableMasterPw` — the
  auto-auth block reads the first and falls back to the second, so leaving either
  behind would have unlocked the gate again on the next load), then returns to the
  campaign picker.

**Table — overlapping fog regions and hidden items**
- Clicking the map as DM stopped at the *first* fog region it hit and never looked at
  hidden items once one matched, so anything underneath was unreachable. Overlap is the
  normal case — a chest inside a fogged room, nested regions, a door on a region
  boundary — and on a real map three layers on one cell is common.
- Every layer under the cursor is now listed, each with its own reveal/hide switch,
  ordered by what is painted on top (the items canvas sits above the fog canvas, and
  within each, later entries draw over earlier ones). A single layer keeps exactly the
  menu it had; only a genuine stack gets the count heading and dividers, and a tall
  stack scrolls rather than running off the screen.

## [214] — 2026-09-10 — My sheet fixes, Map & Tokens retired, handout dialogs

Seven fixes reported after the lamplit redesign went live.

*(There is no 213. It was bumped mid-session and never deployed anywhere; the work
went out as 214 instead, so no user ever ran a 213.)*

**Table — "My sheet"**
- The button was crushed into the icon rail's fixed 38px square, so its label wrapped
  to two lines and the button stood 49px tall against its 32px neighbours. The rail
  now uses `min-width`, so labelled buttons (My sheet, Move, Undo, Multi) size to
  their text.
- Opening the sheet during combat used to close it again a moment later: it clears the
  selected token, and every real-time tick (initiative, active-token HP, character
  updates) then fell through to the active-turn token and took the panel over. A
  deliberately opened own-sheet is now only replaced by a deliberate pick — a token
  click or an initiative row.
- The sheet showed no HP, AC or Speed at all — the stats row was hidden wholesale
  because it is normally filled from a token. It is now filled from the character
  instead (`qroll` returns `hpcur`/`hpmax`/`hptemp`/`speed`); only the parts that
  genuinely need a token — conditions, damage/heal — stay hidden.
- Wearing or removing an item did not update anything. The save fired and its result
  was thrown away, so AC, speed, initiative and the item-derived saves/skills kept
  their old values, and the real-time refresh could not see the tokenless sheet at
  all. The sheet is now refetched after each change, and a save that fails says so
  instead of leaving the tick showing a change the server refused.

**Table — Map & Tokens modal removed**
- The toolbar's map button and its modal are gone. Fog regions and hidden items are
  reachable by clicking them on the map, loading a prepared map lives on the
  prepare-map screen and the console, and the active turn and party HP are in the
  initiative tracker.
- **Clear All Tokens** moved into the Add Token modal, set apart on the left.
- The movement-remaining readout went with the modal; the movement limit itself still
  applies when dragging a token.

**Table — DM can see the players' screen**
- While the table is parked, the DM's banner has a new **See their screen** button
  beside "Bring them back", which drops the waiting screen over their own map so they
  can check the image and caption, and switches back with **Back to map**. It is local
  to that browser: nothing is sent to the server, so what the players are looking at
  does not change while the DM checks it, and "Bring them back" stays reachable
  throughout.

**Table — panel toggle icons**
- The two top-bar panel toggles swapped their stroke chevron for a bare `◀` text
  character and the solid play triangle when pressed — a leftover from the
  emoji-to-icon pass, which sat differently in the toolbar and ignored `currentColor`.
  Both now stay in the chevron family and point the way the panel will move, and carry
  `aria-expanded` plus a title saying what pressing them does.

**Handouts — real dialogs instead of browser ones**
- "New Handout" and "Hand Out" did nothing on the desktop client. Electron does not
  implement `prompt()` — it returns `undefined`, which the code then called `.trim()`
  on, throwing before anything happened.
- Every browser dialog on the page is now an in-page modal matching the table screen,
  and the character picker is a tick list with All / None instead of typing numbers
  into a prompt. Characters who already hold the handout are shown, marked.

## [212] — 2026-09-10 — The lamplit redesign

A full visual and interaction pass over the whole app, developed on `redesign/lamplit`
over 21 commits and merged to `main`. Covers v152–212.

**Design system**
- `css/tokens.css` is now the single source of truth for colour and type. It had been
  the same `:root` block copy-pasted into ten files, already drifted apart
- `css/base.css` holds the primitives and the focus ring, scoped to `html.lamplit`
- `css/app-shell.css` is one full-height DM-tool layout, now shared by all five tools
  (monsters, events, prepare-map, playlists, treasury)
- Fraunces and Atkinson Hyperlegible Next are self-hosted as four variable WOFF2 files
  (180 KB) so the PWA keeps its typography offline
- Repainted navy and gold; a palette change now means editing one file

**Icons**
- `js/lib/icons.js` injects an SVG sprite of 65 stroke icons
- Emoji-as-iconography replaced across 20 pages, the console PWA and 28 JS files. Seven
  deliberate glyphs remain — weather pictograms, the inspiration star, the loot-request
  hand — plus stored chat history, which is user data and was left alone

**Interaction**
- The phone layout existed only as `body.theme-mobile` behind a theme dropdown; it is now
  a real media query. The sheet had been overflowing 1240 px inside a 375 px viewport
- Eleven tab strips were `<div onclick>` with no `role` or `aria-` attributes anywhere on
  the page. They are now a WAI-ARIA tablist
- A persistent vitals bar with damage/heal; HP used to live inside the Main tab only
- Ability-score hierarchy un-inverted, and touch targets sized for a thumb

**Fixed**
- Five separate bugs traced to one cause: a surface that never loaded `base.css`. The
  table pop-outs (built with `document.write`), the whole console PWA, `music.html`
  painting a white canvas inside the table modal, `login.html` rendering an icon at the
  SVG default 300×150, and the desktop app's own screens. `color-scheme` and `.lt-icon`
  moved into `tokens.css`, the one file every page links
- `base.css` scoped its element rules as `html.lamplit <el>`, which outranks any plain
  class in a page stylesheet. Its 21 element rules are now wrapped in `:where()`, which
  contributes no specificity
- The table's Music Player modal was a fixed 600 px box

**Documentation**
- README rebuilt with a screenshot for every page, technology badges, and the desktop
  client given its own block at the top

## [151] — 2026-09-09 — Waiting screens

Park the table on a full-bleed image between scenes. Players get the image over the map
and the left panel but keep their character panel, so they can still roll; the DM keeps
the map and carries on arranging it.

- Hiding is enforced **server-side**: while parked, a player's `GET /api/table` returns
  `hasMap:false`, no fog or hidden items, and only their own token
- `/api/table/map` used to redirect to a fixed static path that `express.static` would
  serve to anyone, so a guard on the API alone would have been cosmetic. A
  `parkedCampaigns` set gates that one static file, re-derived at boot so a restart
  mid-break cannot expose it
- A player whose character has no token on the map now still gets their sheet in the right
  panel, with their own portrait — reachable any time from a new **My sheet** button
- *(no frontend bump)* The per-process chat log became a map keyed by campaign. Latent
  rather than live: production runs the local SQLite backend, where chat was always
  campaign-isolated
- *(no frontend bump)* The InstantDB backend was retired — 240 `DB_PROVIDER` guards and
  318 calls removed across 21 files, −990 lines. That path had already decayed: handouts,
  notifications, weather, calendar events, drawings and prepared maps all answered 501 or
  empty there

## [147] — 2026-09-08 — Notifications

Covers v144–147.

- People are told what happened to them: loot handed out, handouts resolved, and the
  quieter half of the event stream
- Dice and chat notifications, and real Windows toast popups through the desktop client
- A music notification opens the player in its own window

## [143] — 2026-09-08 — Free loot is requested, not taken

Players ask for a free-loot item and the DM hands it out, instead of claiming it directly.

## [142] — 2026-09-08 — One music player page

- The modal, the pop-out window and the desktop app now share a single music player page
- *(no frontend bump)* Music playback became per campaign

## [141] — 2026-09-07 — The Windows desktop client

An Electron **thin client** that renders the pages the server already serves, so the web
app is unchanged and nothing needs redeploying when the desktop app changes.

- Multi-monitor windows, each remembering size, position, monitor, fullscreen and zoom
- Global hotkeys (`Ctrl+Alt+T/D/C/R`) that reach a window from another application
- Tray icon, application menu, per-window zoom, native Save dialogs
- First run validates the server address; self-signed certificates are trusted per host
  after an explicit prompt and pinned by fingerprint
- The login survives opening a second window; role-aware music shortcut; 9 MB trimmed
  off the build
- The app is offered as a download from the character sheet's nav menu — Windows only,
  and never from inside the desktop client itself

## [140] — 2026-09-05 — Handouts

Covers v136–140. A handout carries an optional prompt and two bodies: one read on a
successful skill check, one read instead on a failure.

- The check is **blind**. The player presses a neutral *Examine* button and never learns
  which skill was tested, the DC, or what they rolled. The roll happens on the server
  using the character's own modifier, so it cannot be forged
- Nothing reaches a player until the DM presses Success or Fail; the DC only pre-selects
  a suggestion
- A Handouts tab in the table's right panel runs the whole flow from the map
- One dialog hands a handout to any mix of characters and shows their checks arriving live
- A handout pops once; reloading the page no longer replays it

## [134] — 2026-09-05 — Multi-tenant campaigns

The server now hosts any number of campaigns, each a fully separate tenant with its own
DM password and its own set of SQLite files.

- Cross-campaign reads are impossible by construction: nothing filters on a `campaign_id`
  column, so there is no `WHERE` clause to forget — a request simply never holds a
  database handle that reaches another campaign
- `lib/request-context.js` resolves the campaign at property-access time through an
  `AsyncLocalStorage` store and a set of proxies, so roughly 200 existing route handlers,
  ~130 broadcasts and ~103 auth calls became campaign-scoped **without being edited**
- `/` is now the campaign picker; the campaign cookie is why none of the 276 frontend
  `fetch()` calls needed changing
- `MASTER_PASSWORD` became the super-admin key: create and delete campaigns, unlock any
  campaign, and recover a lost DM password

## [133] — 2026-08-25 — Treasury

Loot and the shop merged into a single Treasury: one item list with a Hidden / Free Loot /
Shop switch, item images, and unidentified items that show as such to players.

## [129] — 2026-06-21 — Map prep overhaul

Move tool, token portraits, multi-select recolour and undo on the prepare-map screen.

Also in this period, without a recorded frontend bump:

- **2026-07-04** — Playlists screen redesigned as master-detail: track reorder, bulk add,
  multi-upload, and a table soundboard

## [125] — 2026-06-20 — Maintenance page

A DM-password-gated, unlisted `/maintenance.html` listing every connected real-time
client: IP, identity, login time, current page, transport and user-agent.

- Client-supplied identity is spoofable, so the dashboard is informational, not an auth
  control. `X-Forwarded-For` is trusted only when `TRUST_PROXY` is set, and every field
  is length-capped and escaped

## [124] — 2026-06-20 — Field-level character save

Character saves became field-level, so two people editing the same sheet stop clobbering
each other.

## [123] — 2026-06-19 — Weather

A daily weather roller: temperature, wind and precipitation each get their own d20 against
configurable thresholds, with temperature swinging from a session baseline and
precipitation falling as snow below freezing. Results show as icons on the calendar grid
and in a table toolbar widget.

## [114–117] — 2026-06-19 — Item bonuses and the tabbed right panel

- Items can carry bonuses to saves, skills and ability checks
- The classic HUD was retired; the table's right panel became tabbed with combat sub-tabs
- Adjust HP reworked: quick buttons set the value, Dmg/Heal apply it
- Fixed pop-out CSS going stale, and index versioning at `/`

## [108–113] — 2026-06-15 — Player calendar journals

Players author their own dated calendar entries, shared by default or kept private to
themselves and the DM, each able to carry media attachments.

## [103–107] — 2026-06-09 → 06-14 — Raw database backup

- One-click download of every SQLite database as a single streamed `.tar.gz`
- Clicking a combatant in the initiative list loads them into the right panel,
  permission-gated
- Fixed apostrophes breaking inline handlers, via an `escJs()` escaper

## [94–102] — 2026-06-05 → 06-08 — Actions, 3D dice and pop-outs

- **Actions tab** aggregating weapon attacks, action-flagged spells and freeform custom
  actions with limited-use tracking and rest recharge
- Flat d20 and d10 replaced with 3D CSS dice — an icosahedron and a pentagonal
  trapezohedron
- Table panels pop out into separate browser windows; the real DOM node moves across
  windows and keeps updating over SSE
- Group checks and saves: select several tokens, each rolls by its own bonus, results post
  as one combined chat message
- An **Ask** dice mode, select merged into the move tool, and equipment wear/unwear in the
  right panel recomputing AC, initiative, speed and spell DC
- Character XML export/import round-trips actions and spell action/duration fields
- The service worker went **network-first for HTML**, cache-first for versioned static
  assets. Cache-first HTML had been serving a stale app shell to mobile Chrome PWAs,
  hiding newly added pages

## [76–91] — 2026-06-04 → 06-05 — The initiative rewrite

- Initiative rebuilt on a clean API after a run of bugs: wrong HP during combat, stale
  player portraits and AC, and cross-contamination between entries
- Draw tool gained a select mode — edit, move, reshape and delete existing shapes
- Real-time AC sync between the sheet and the table
- Token drag activation cut from 500 ms to 100 ms
- Chat sender identity fixed: players post as their own character, the DM as the selected
  token
- Monster types hidden from the sheet's initiative list; identifier only

## [63–68] — 2026-06-03 — Table screen UI overhaul

Panel auto-hide, character sheet redesign, click-to-reveal map fog, monster search in the
add-token modal, and a floating zoom widget. The modern HUD became the default.

## [53–56] — 2026-06-02 — Chat images and prepared tokens

- Drag-and-drop image sharing in chat, with upload progress, for every user
- Tokens can be placed, given portraits, hidden and edited during map prep

## [46–51] — 2026-05-29 → 05-30 — AI Dungeon Master

A text-adventure DM for solo play in the Forgotten Realms.

- Runs against LM Studio, OpenRouter or OpenAI, with dice rolling and scenarios
- Mobile-first layout, a retry system with a Stop button, and back/continue on ended
  sessions
- Turkish language support, stored per session and injected into the system prompt
- A prompt-quality overhaul covering narrative craft, NPC depth, pacing and combat

## [29–45] — 2026-05-17 → 05-24 — Frontend versioning, and the initiative overhaul

- **`FRONTEND_VERSION` introduced** (v29) — the cache-busting scheme this changelog is
  numbered by
- Initiative overhaul, monster initiative and bulk selection
- Monster vulnerability and initiative-bonus fields; per-token portrait upload; real-time
  monster updates
- AC and Speed bonus fields; the Fly condition and three-letter condition abbreviations
- Clicking a token name selects it and pans the map there
- The music pop-out player, and a fix for dismiss-on-load double play
- *(no frontend bump)* The Vitest suite was built from scratch — 449 tests across 16 files
  at the time, covering the table and character-sheet screens

---

## Before frontend versioning — 2026-04-04 → 2026-05-14

No cache-busting scheme existed yet, so these are grouped by date rather than version.

### 2026-05-13 → 05-14 — Stories, and the server split
- `server.js` split into semantic route modules
- The comic-style story system: dashboard, panel builder and viewer, with a character cast
  multiselect by portrait and a password gate accepting the DM or any character password
- Fixed `white-space: pre-wrap` on monster stat blocks and chat

### 2026-05-04 → 05-10 — Login, PWA and music
- Login and permissions: per-character passwords, a DM password, and auth guards
- The console PWA for phone and tablet: session sync, an Actions tab, DM controls, a D-pad
  for moving the selected token, and safe-area padding for notched phones
- Monster actions panel with action-to-chat
- Music: playlist redesign, now-playing bar, seek, duration, loop modes, position sync,
  and a 50 MB upload limit with a progress bar
- Chat bottom bar, text formatting fixes and local volume control

### 2026-04-26 → 04-27 — The module split
- `table.js` (2940 lines) split into 12 focused modules under `js/table/`
- `index.js` split into 14 modules under `js/index/`
- Shared code extracted into `js/lib/` — lightbox, realtime connection and D&D constants —
  removing the duplication between the two screens
- Monster dice rolling, an info modal, initiative advantage/disadvantage, and editable
  token identifiers
- Clickable column sort on the spell table; videos open in the lightbox
- DM per-message chat delete

### 2026-04-20 → 04-22 — Conditions, concurrency and the calendar
- D&D 5e status conditions on tokens, shown in the HP tracker with 5e.tools links; any
  player can toggle conditions on their own token
- Token operations serialised through an operation queue, in four phases, to stop races
  under concurrent play: re-entry guards, request serialisation, drag cancellation on
  remote removal, and selection clearing when the selected token disappears
- Players blocked from moving monster tokens by arrow key or direct API call
- The Forgotten Realms Calendar of Harptos, with Roll of Years names for 1501–1600 DR
- Performance pass and the multi-size image system: every upload generates an 80×80
  `_thumb.webp` and a 500 px `_medium.webp`
- Dice animation on the character sheet, and text chat on every screen

### 2026-04-12 → 04-18 — Real-time drawing and HTTPS
- Real-time drawing tool on the table
- Monster names hidden from players — identifier only
- HTTPS with HTTP-to-HTTPS redirect and a certificate renewal script
- Backup/restore reworked as selective per-section, non-destructive import
- Initiative fixes: orphaned entries, click-to-view, auto-advance, previous turn
- Shop item tagging

### 2026-04-04 — Initial release
- The D&D 5e character sheet and shared virtual table
- Image and media storage moved from database blobs to the filesystem
- Map prep with hidden-item cloning and positional placement
- The Events screen for DM campaign tracking

---

## Keeping this file current

`CHANGELOG.md` is updated **as part of every release**, alongside the paired
`FRONTEND_VERSION` / `sw.js CACHE` bump — see the frontend release process in
`CLAUDE.md`. A release that changes what a user sees but leaves no entry here is an
incomplete release.

Add the new version at the top, dated, with a one-line summary of what the release is for
and bullets grouped the way the entries above are. Backend-only changes that ship in the
same deploy belong under that release, marked *(no frontend bump)*.
