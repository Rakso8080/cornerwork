# CORNERWORK

Phone-first boxing and fitness coaching. Technique rounds, footwork drills, pad work, conditioning, strength, a generated weekly plan and a training calendar — all in one installable web app.

## Live app

**https://rakso8080.github.io/cornerwork/**

### Install it like an app

- **iPhone / iPad (Safari):** Share → **Add to Home Screen** → Add.
- **Android (Chrome):** menu → **Install app** (or **Add to Home screen**).
- **Desktop (Chrome / Edge):** open the address-bar install icon, or use **Profile → Install app** inside CORNERWORK.

The app runs standalone after installation and keeps working without a connection for the parts already cached. Training data stays in the browser's local storage.

## What is inside

- Guided boxing, shadowboxing and combination rounds
- Camera Coach with on-device pose tracking for pad work and bodyweight drills
- Six animated footwork drills with called cadence
- Conditioning and strength sessions
- Week planner: goal, level, training days and session length → a seven-day plan with rest days
- Calendar for classes, gym sessions, roadwork and other commitments
- Progress, check-ins, rivals and custom workouts

## Development

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

```bash
npm run build     # typecheck + production build into dist/
npm run preview   # serve the production build locally
```

## Deploying to GitHub Pages

GitHub Pages serves the built app from the **`gh-pages`** branch. After changing the source on `main`:

```bash
npm run deploy
```

That builds the app and pushes only the production files to `gh-pages`. The `main` branch stays as clean source; `dist/` is not committed there.

The app uses hash routing (`/#/week`, `/#/camera`, etc.), so GitHub Pages needs no SPA rewrite rule. `public/.nojekyll` keeps Pages from processing the build as a Jekyll site.

## Privacy

No account is required and there is no analytics. Camera frames are processed on the device; nothing is uploaded. Calendar entries and training history stay in local storage on the device.