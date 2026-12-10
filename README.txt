NEON DRIFT 2.2.2 — ARSENAL EXPANSION

Extract this ZIP and upload all files directly to the existing GitHub Pages repository root (replace matching files). Keep any existing sectors/ artwork and unrelated files. Commit changes. Reload the same game URL; saved scores and ships use the same storage keys.

New in iPhone mode: tap FIRE: LEFT / RIGHT in the header to change the superweapon button side. Left is now the default for players without a saved preference. Explicit left/right preferences are remembered in local storage. Auto-firing and touch steering are unchanged.

New ships: Phantom (45,000 points), Valkyrie (75,000), Eclipse (110,000), Leviathan (10 boss victories). Previous records qualify. Existing six ships and stats retained.

Atomic score milestones now occur every 1,334 instead of 1,000 points (~25% fewer opportunities at equal scores); atomic power and other pickups are unchanged.

Graphics: cached hull accents, engine exhaust and light star streaks; extra animated effects disabled in reduced-motion and low graphics modes. Existing performance controls and PC layout preserved.

Original sector art is not included in this source export: retain existing sectors/ artwork.

New app branding: the browser/desktop ICO, iPhone apple-touch-icon, 192px and 512px icons, original logo PNG and relative-path web app manifest are included and linked in index.html. On iPhone, open the game in Safari and use Share > Add to Home Screen. If an old shortcut keeps its old icon, remove only the shortcut and add it again; do not clear browser website data. The manifest does not add offline play.

2.1.7: mobile viewport measurement and single bottom safe-area allocation; dedicated iPhone mode only. The installed app checks version.json on open/resume and periodically while at the launch/game-over screen; it never reloads an active/paused run. Upload version.json alongside index.html, game.js and style.css. The older app cannot use the new update checker until it loads this version once. If it remains on an older version, verify the live GitHub Pages URL in Safari, close the home-screen app via the app switcher and reopen. Do not erase browser/site data, as scores and preferences are stored locally. Left is the default for fresh installs, and saved explicit preferences are retained. Tap FIRE: RIGHT to move it to the left.

2.1.8: removed forced physical-screen-height expansion on iPhone, account for status/home-bar regions already excluded by iOS, and improve selected fire-side button contrast. PC layout and gameplay unchanged. Upload the complete package over the existing site and retain sector artwork.

2.1.9: fixed mobile shell uses CSS safe-area insets once, with conservative standalone iPhone portrait minimums. Separate landscape layout: wider arena, single-row header, compact side-by-side footer and two-column launch menu. No physical-screen-height guessing. PC and gameplay code unchanged. Real iOS verification still required.

2.2.0: removes the deprecated translucent iOS status-bar meta tag and uses a sticky opaque header in installed iPhone mode. Existing edge-to-edge installs keep controls below the native blur band and use the large viewport in portrait. No screen-height override for fresh/non-edge installs or Safari tabs. Tap the version label on the launch screen to see local screen-fit measurements; no information is transmitted. Existing saves and PC gameplay are untouched. Older home-screen installations may retain their original status-bar style. Do not delete the installed app or clear website storage to troubleshoot. Test on actual iPhone before relying on the new fit.

2.2.1: iPhone Log, Hangar and Superweapon dialogs now reserve safe-area space, with a fixed Close control and separate scrolling content. Pause or finish a level to access New Game / Restart. Confirming ends and records the previous flight before starting from Level 1; cancel preserves the paused/intermission run. Existing saved progress, settings, game balance and main layout unchanged.

2.2.2: five superweapons, including Singularity Vortex (6s, gravitational pull and collapse) and Phoenix Protocol (8s, damage protection and contact destruction). Four additional ships: Spectre (140,000 points), Aurora (180,000), Sentinel (15 bosses), Hyperion (250,000). Choose MODE on the launch screen or after a run: Classic (original campaign), Blitz (half-length stages), Iron Flight (one shield, no field repair). New modes have separate top-10 boards and personal bests; all lifetime stats and unlocks are shared. Classic records and storage keys preserved. Previous mode selection is saved. Existing iPhone safe-area styling and performance controls retained.
