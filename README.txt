NEON DRIFT 2.1.4 — MOBILE EDITION

This source update uses the supplied v2.1.3 saved HTML, JavaScript and stylesheet. It removes only the injected ChatGPT site editor widget from the recovered HTML (the hosting platform adds its own widget); the game markup is retained. Version label updated to 2.1.4.

To update the ORIGINAL online project: back it up, apply game.js and style.css to the matching files in the existing site source, and update the original version label in index.html to 2.1.4 (the included index.html is a recovered browser snapshot cleaned for local testing; prefer the original project HTML if available). Keep all existing assets, hosting settings, other files, localStorage keys and origin. Do not replace the entire site with this ZIP. Test and publish using the existing site editor.

LOCAL PREVIEW: Extract all files to a folder and open index.html. The original sector artwork (sectors/*.webp) and Neon-Drift.ico were not present in the supplied files. Background gradients remain; the original online assets should be retained, not replaced. Local preview scores are separate from the online game's browser storage.

Chromium tests using actual supplied game page (injected site widget omitted):
Viewport       Old arena height  New arena height
320 x 568      231px             280px
375 x 667      342px             376px
390 x 844      508px             553px
430 x 932      596px             641px
1440 x 900 PC: measured header, HUD, progress, status, arena and footer geometry identical; mouse follow from header passed. Mobile synthetic touch test: no touchdown jump, immediate target reversal at edge, secondary pointer ignored, cancellation clears drag. Level 1 target remains 7200. No page JS errors during test. Not tested on physical iPhone/Safari; no live deployment performed.
