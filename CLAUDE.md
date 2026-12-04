# Last Ember

Couch co-op top-down zombie defense. The game runs on the Node server; every device (phone, laptop, TV) is a
window into it. README.md is the player-facing reference (controls, enemies, gear, unlock tiers) — keep it in step.

## Run and test

- `npm start` runs `run.js`, a launcher that restarts `server.js` by itself when server.js changes: the server saves
  the exact running game, exits with code 75, and the new one resumes it. Port 4500 (next free one if taken).
- `npm test` = `test/bot.js` (headless bots + every enemy/build behaviour), `test/server-smoke.js`, `test/autosave.js`,
  `test/guns.js` (every gun at every upgrade milestone, ~1 min), `test/fortress.js`, `test/gateway.js`.
  `server-smoke` has one timing-sensitive assert ("paused from the phone") that can fail when run right after
  bot.js under load; it passes alone.
- `npm run check` runs the same suite quietly: one line per file, output only for a failure. Use this, not `npm test`,
  when working in a Claude session.
- `SEEDS=12 npm run turrets` measures turret damage per dollar (noisy: the reference Gun Turret swings ~25%).
- The owner is usually playing while changes are made. **Live updates** apply edits under `public/` to the running
  game (rules are hot-swapped via serialize/load; pages reload, but wait for dawn if a night is running). A half-tuned
  rule change lands in their fight immediately: finish and test a change before saving it into `public/js/sim.js`
  or `data.js`, and say so when a change will hit a live round.

## Layout

- `public/js/data.js` — all numbers: WEAPONS, STRUCTS, ZOMBIES, PERKS, TIERS (supply-drop unlocks), turret info text.
- `public/js/sim.js` — the rules (server-side, no DOM): flow-field pathing, zombie behaviours, builds, nights, saves.
- `public/js/netview.js` — snapshot encode (server) and `Mirror` (client stand-in for the sim) + `Replay`.
- `public/js/render.js` — canvas renderer: ground, decal layer (blood/corpses), sprites, particles, lighting, HUD.
- `public/js/audio.js` — all sound and music synthesized (gun-sound and music styles are selectable per device).
- `public/js/host.js` + `host.html` — big screen (`/screen`): keyboard/mouse and gamepad players, lobby, terminal.
- `public/pad.html` — phone view and controller. `public/js/shopui.js` — shop shared by both. `sounds.html` — sound test.
- `server.js` — networking, saves (`saves/`, lost runs in `saves/lost/`), admin terminal, live updates, hand-over.

## Things that bit us (do not repeat)

- **Wall clock steps backwards here.** Under this WSL setup `Date.now()` jumps back ~1.46 s every ~32 s. Server
  pacing, snapshot timestamps and the music clock use `steady()` in server.js (wall start + hrtime). Never pace or
  measure with `Date.now()`; test clients must use hrtime/`performance.now()` or they cannot see the gaps.
- **Never read pixels back from the game canvas** (`getImageData` on it): it stalls the GPU and caused periodic freezes.
- **Wire format uses names, not list positions**, for structure ids and guns, so a stale page cannot mislabel builds.
  Pages compare `meta.build` (a hash of `public/`) and reload when it changes.
- **Status messages:** the per-player state (`st`) has `build` = the selected build tool. Do not reuse that field name
  (a code-version field named `build` once made every screen think it was in build mode; it is `code` now).
- **Removed content must not break old saves or screens.** `GD.cleanForecast` drops unknown enemy types; `Sim.load`
  filters unknown structs/zombies and refunds retired perks (`RETIRED_PERKS`). Renderer lookups by enemy type must
  tolerate a missing type (one crash in the HUD used to blank the whole picture every frame).
- **Zombies must stay reachable:** once on the map they are clamped inside it; bullets live 300 px past the edge.
- **Browsers block audio until a click/key on that page**, and forget it on every reload; the big screen shows a
  "Sound is off" prompt and retries on any input.
- Tests that place a zombie and expect it to walk somewhere: it targets the nearest of survivor, lure **or campfire**,
  and follows the flow field cell to cell (it may pass a cell diagonally and miss a floor trap).

## Design direction (owner's preferences)

- Zombie wave tower defense at heart. Keep new systems inside the shop vocabulary (guns, builds/turrets, perks).
  No relic/event/meta-progression layers without asking first.
- Economy: Scavenger was removed and Engineer no longer discounts turrets because together they doubled late-game
  money. Supply drops unlock gear every 5 nights (start kit is deliberately small). No "pick a reward" screens.
- v3 balance (owner's brief): fewer, tougher zombies so players can dodge between them (`GD.HORDE` = 0.6 scales count;
  health and bounty are divided by it; bosses untouched), hand guns a little stronger than turrets early, turrets
  expensive enough that each is a big deal, gun upgrades compounding (`GD.UPG`: +20% damage and +20% price a level) so
  a heavily upgraded hand gun stays as good value as turrets late on (he wants hand guns very relevant late), a tight economy, and
  every gun viable and distinct late (per-gun upgrade prices `GD.UPG.first`; new abilities at Mk 6/11/16 in
  `GD.GUN_PERKS`, applied by `GD.gunAt(id, lvl)` - always read a held gun's stats through it; turret-mounted guns stay
  Mk 1; `node test/guns.js` measures every gun at every milestone), and
  cash drops you must walk to (`GD.DROP`, `sim.cash`, sent as `C` in snapshots). Keep total income and total horde
  health per night the same when retuning; check with `npm run balance` and `npm run turrets`.
- Gear that scales: Leviathan, Hellmouth, Sunlance and Phoenix Pyre damage follows `hpMul(night)`; big zombies resist
  stuns/knockback/chill (see `stun` in data.js). Leviathan and Hellmouth are bolted to a fixed arc (two-click aiming).
- Losing must never come out of nowhere (owner's complaint about the Abomination killing the fire). Campfire damage is
  announced: `fireHit` carries the amount (`v`, `big`), `fireLow` fires at 75/50/25/10%, big zombies (`r >= 28`) wind
  up for 0.7 s (`fireWind`, closing ring) and then land a double blow at the same damage over time; a stun cancels it.
  The HUD shows the fire's health at the top once it is hurt. Keep any new threat to the fire telegraphed the same way.
- Art goal: gritty, not cartoony. Blood comes from the dark `BLOOD`/`BILE` palettes via `goreCol`, irregular `blot`/
  `drop` shapes, directional exit spray, creeping pools, drying. Zombies use pre-rendered rot/volume sprites.
  Gore setting: Full / Reduced / Off (`R.gore`). Verify visual work with screenshots.
- Graphics styles are per device (`R.style`, `le_style` in localStorage, list in `Renderer.STYLES`, switched with
  `R.setStyle`; Classic must stay untouched). Each style has its own file `public/js/look-<id>.js` registering
  `Renderer.LOOKS[id]` with its own drawing: `zombie`, `player`, `sprite`, `struct`, `under`, `over`, `flames`
  (render.js calls them through `this.lk`). The owner rejected a first Charcoal that was only a grey filter over
  Classic art: a style must have its own hand-made art and match its concept in `docs/style-concepts*.png`; review
  each with screenshots against the concept. Charcoal also uses a CSS greyscale filter on the main canvas (fallback
  for builds without bespoke art), a stroke sheet `R.paper` above the darkness, and draws colour (flames, flying
  blood, tracers) on the fx layer. Woodcut (`look-woodcut.js`) is done the same way (it reuses `R.SHAPES` from the
  charcoal file, so load order matters). Watercolour (`look-watercolour.js`) blends the world layer onto the paper
  with CSS multiply and turns night into a pale fog (`paleNight`). A look also themes the menus (`public/looks.css`,
  keyed off `<html data-look>`), the HUD fonts (`hudFont`/`titleFont`) and, via `STYLES[].sound`, music and gun sounds
  (`Renderer.setTheme`). Settings live in the shared Graphics panel (`js/gfxmenu.js`, thumbnails in `public/img/`).
  The owner wants every new look to bring matching menus and sound. Stained glass (`look-glass.js`, style id `glass`) is done. Cross-stitch (`look-stitch.js`, id `stitch`) lays a linen sheet with X-shaped holes
  over the world (`lk.overlay` -> `R.lkLayer`) and draws kill threads onto it (`lk.event`, cleared by `lk.reset`). Queued, one at a time with his sign-off: 
  (none left: Shadow puppet theatre is `look-puppet.js`, id `puppet`; A child drew this is `look-kid.js`, id `kid`,
  which repaints the ground each dawn from `R.kidNight`). All seven looks he asked for are in.
- Painted looks (owner chose both from concept art in `docs/concept-*.jpg`): `look-knife.js` (id `knife`) holds the
  paint toolkit `R.PAINT.make(cfg)` and `look-swirl.js` (id `swirl`) is a second config of it, so knife must load first.
  Ground is painted once; zombies/survivors are flat drawings repainted stroke by stroke and cached per type/colour;
  builds are the classic sprite repainted (`lk.sprite`); the night is a half-size sheet of strokes on `R.lkTop`
  (`lk.top`, a layer above the darkness) masked every other frame by drawing `R.light` with `destination-in` (no pixel
  read-back from the game canvas; reads are only from the look's own small offscreen canvases at build time). Light
  is added in `lk.over` as warm additive glows and a flashlight wedge (the darkness alone made lit areas too faint).
  `STYLES[].more` hides a look behind "View more" in the Graphics panel (woodcut, watercolour).
  A device with no stored look gets `Renderer.DEFAULT_STYLE` (`charcoal`, owner's choice) and, if it has never chosen a
  sound either, that look's music and guns. He rejected a choose-your-look screen on first load.
- `lk.bloodMul` multiplies a look's flying blood and ground marks (Charcoal: 4, owner asked for double twice).
- Blood is per look: `lk.splat(R, decalsCtx, x, y, r, bile, alpha, ang)` replaces the classic ground blood for that look
  (and switches off classic pools and landing drops); `lk.tick` runs each frame (watercolour drips). The owner singled
  out the cross-stitch threads as the model: gore should be made of the look's own medium (smears, cut wedges,
  running washes, glass shards, stitches, torn cloth, crayon scribble), not recoloured classic splats.
  The same goes for what flies off (`lk.fleck`, which also replaces classic gib chunks), the dead left on the ground
  (`lk.body`), and effect rings / lightning (`fxInk`, `fxDash`, `fxOver`). He asked for this to go further than
  realism: in the child's drawing, kills are comic POW bursts and flying doodles, not blood.
- Balance rules in one place (numbers in `data.js`): zombie count x `HORDE` (0.6), health and bounty / `HORDE`; a kill
  pays 77% at once, the rest arrives as cash drops (`DROP`); gun upgrade level L costs `UPG.first[gun] * 1.2^L` (rounded
  to $10) and multiplies damage by `1.2^L`, max level 40 (Mk 41); `MILESTONES` [5, 10, 15] = Mk 6/11/16 add the gun's
  three `GUN_PERKS`; a gun on a turret costs `GT_COST[gun]` and fires at `GUN_TURRET` dmg/rate x `mul[gun]`.

## Hosting: gateway.js, Docker

`gateway.js` (`npm run serve`, the Docker `CMD`) is the public front: it forks one `server.js` per session on
127.0.0.1 (env `LE_ROOM`=code, `HOST`, `SAVE_DIR`/`LOG_DIR` under `DATA_DIR/rooms/<CODE>`, `PUBLIC_URL`=base`/j/<CODE>`,
`MAX_PLAYERS`, `MAX_CONNS`, `LIVE=0`), remembers the visitor's session in the `le_room` cookie and proxies every other
request and the `/ws` upgrade to that child, so pages keep their absolute paths. Own routes: `/lobby`, `/new` (POST),
`/join`, `/j/<CODE>[/screen|pad]`, `/leave`, `/healthz`. Limits live there (rooms, sockets per room/IP, create and
code-guess budgets, same-origin check on `/new` and `/ws`, optional `CREATE_KEY`). `server.js` only changes behaviour
when `LE_ROOM` is set (flood drop, save pruning, save-on-SIGTERM, no LAN addresses in `/info`); `npm start` is the
unchanged single LAN game. Known gap, accepted: inside a session everyone is trusted (screen = host, player ids can
be taken over). `test/gateway.js` covers codes, isolation, limits and the old crash. Docker itself is not installed on
the dev machine: the image has never been built here. `BASE_PATH=/last-ember` puts the game in a folder of a
shared site: the gateway strips the prefix inbound and re-adds it to redirects, the cookie path, landing links and (by
rewriting `src|href|action="/` and injecting `window.LE_BASE`) the proxied pages; page scripts must build any absolute
URL as `(window.LE_BASE || '') + '/...'`. `TEST_BASE=/last-ember node test/gateway.js` runs the checks in a folder.
This repo is only the game: the owner will build his games-site front page separately (he asked for the hub example to be removed). Security review notes: a cookie is a code guess too (every
miss is budgeted, a locked address is refused right codes as well); landing pages must not send
`Referrer-Policy: no-referrer` (browsers then post `Origin: null` and `/new` refuses it); proxied HTML gets a CSP
limited to its own host; `TRUST_PROXY=1` only when the tunnel is the sole way in.

## Fortress mode

`sim.fortress` (terminal `fortress on` only: the owner says the mode is not ready, so the lobby MODE buttons show only while it is on; sent as `meta.fort`, saved). The Dev mode button is hidden the same way until `dev on` (`sim.dev.panel`). Rules in `GD.FORT`: east-only
spawns on a strip (`inField`; zombies and survivors are clamped to it, the flow field prices cells outside it at 30),
zombies target only fires/Campfires/lures unless a survivor is within `near` px (owner's request; survivors are
not flow-field sources in this mode), kills pay `kill` of the bounty and each `camp` struct (Campfire, `fort: true`, max 6, price x1.5 each) pays `camp` of
every bounty to the team (`feedCamps`/`payCamp`, paid per kill so stalling a night earns nothing). `GD.live`
(`fort`, `camps`) is what `GD.unlocked` and `GD.structCost` read: the sim sets it in `syncLive()`, screens set it in
`Mirror`. Campfires use the classic sprite (stone ring, logs) plus live flames drawn in render.js after `drawHot`, in every look (no bespoke art yet). `test/fortress.js` covers it.

## Working frugally (owner is on a small plan)

- No broad rereads, no speculative systems. Durable knowledge goes in this file or README.md, not in the conversation.
- Tests: `npm run check`; never paste full test logs. Measurement scripts: pipe through `tail`.
- Screenshots only when a visual change needs checking, and then one tiled, downscaled image rather than several
  full-size ones. Do not re-read old PNGs in `docs/`.
- Exploring unfamiliar code: grep for the symbol and read that range; for anything wider, use an Explore subagent and
  keep only its summary.

## Headless screenshots (the Chrome extension is usually not connected)

Launching Chromium through Playwright hangs on the first canvas draw. Start it yourself and attach:
`chrome --headless=new --no-sandbox --use-gl=swiftshader --disable-features=CanvasOopRasterization
--remote-debugging-port=9333 --user-data-dir=<fresh dir>` (binary in `~/.cache/ms-playwright/chromium-1248/`, needs
libnspr4/libnss3/libasound unpacked onto `LD_LIBRARY_PATH`), then `chromium.connectOverCDP('http://127.0.0.1:9333')`.
Run a test server with `PORT=4567 LIVE=0 SAVE_DIR=<scratch>`; open `/screen`; the lobby terminal (backquote) takes
`night N`, `money on`, `unlock on`; blur the terminal input before pressing Enter to start. For close-ups use a
3200x1800 viewport and crop; set `window.__game.R.dark = 0.04` just before a shot to see zombies lit.

## Git

Branch `v1`, one commit ("Last Ember v1"); everything since is uncommitted. Commits are GPG-signed and need the
owner's passphrase, so committing fails non-interactively: stage and hand the `git commit` command to the owner.
