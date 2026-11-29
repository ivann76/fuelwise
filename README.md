# Fuelwise

Open index.html in your browser, or open the folder in VS Code and use Live Server. No installation or backend is required.

Files:
- index.html: page layout and form
- style.css: responsive design
- app.js: records, tank calculation, brand comparison, suggestions, backup import/export

Records are saved in browser localStorage, separately for each browser and website address. Export backups before clearing browser data. Google Fonts requires an internet connection; fallback fonts work offline.

## How tanks are measured (v2)

1. Fill to full (nozzle click-off) and tap **Fill up & finish tank** (the "+" button on phone). Enter the odometer, brand, litres and cost.
2. A tank runs from one full fill-up to the next full fill-up. The next full fill-up finishes the open tank automatically: km = odometer difference, litres = everything added since the start fill. There is no distance to type in.
3. The tank is credited to the brand it started with. Top-ups (not filled to full) are allowed; their litres are added to the tank.
4. Brand result = total km ÷ total litres across its tanks. RM per km uses the price paid for that brand's fill-up.

Accuracy rules:
- A brand is ranked only after 3 counted tanks, and a winner is named only when two brands have 3+ tanks. If the gap is inside the tank-to-tank spread, it says "too close to call".
- Tanks with top-ups of another brand are marked "Mixed fuel" and skipped.
- "Clean tanks only" (optional) also skips the first tank after switching brands, because of leftover fuel from the old brand.
- Brands are compared within one fuel grade only (default RON 95).
- "Fill next" suggests the brand with the least data (ties: the one used longest ago). Use "Skip" for brands you can't get nearby.

Old records from version 1 have no odometer, so they are kept aside in your backup and not used for comparison.

Home Screen app: host the folder on any https site (GitHub Pages, Netlify, Cloudflare Pages), open it in Safari on iPhone, then Share > Add to Home Screen. The Home Screen app has its own storage, separate from Safari, so use Export backup in Safari and Import in the app once.
