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
- Circle: mutual friend requests by code or invite link, request badges and shared progress cards
- Progress, check-ins, older saved cards and custom workouts
- A sparring log: rounds, partners and notes, added by hand when you train away from the app
- Body weight, measurements and progress photos on one Body tab
- Monthly and yearly goals, with a recap of sessions, minutes, weight and waist change
- CSV exports for sessions, food and weight, plus a private cloud backup of your history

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

## Enabling the live Circle

The Circle needs a free Supabase project so two phones can share requests and progress. Until it is configured, the rest of the app works normally and the Circle shows a setup message.

1. Create a free project at [database.new](https://database.new/).
2. In **SQL Editor**, paste the contents of [`supabase/social.sql`](./supabase/social.sql) and run it once. Then run, in order, [`supabase/chat.sql`](./supabase/chat.sql), [`supabase/presence-crew-qr.sql`](./supabase/presence-crew-qr.sql), [`supabase/crew-training-loop.sql`](./supabase/crew-training-loop.sql), [`supabase/circle-next.sql`](./supabase/circle-next.sql), [`supabase/class-rsvp.sql`](./supabase/class-rsvp.sql) and [`supabase/history-backup.sql`](./supabase/history-backup.sql). Each file is safe to run again. `class-rsvp.sql` is what lets friends see your “I’m going” / “I’m not coming” answers, notifies them when your answer changes, and sends your class reminders on time even when the app is closed (a `pg_cron` job checks every five minutes; quiet hours and the notification switches still apply). `presence-crew-qr.sql` also lets a running class or gym session publish a training status to accepted friends while it lasts: a booked class shares its name and place, while a free-form entry only shares its type — never its title, note or location — and a manual check-in always wins. If the status cannot be saved, the Circle card says so instead of staying silently wrong.
3. In **Authentication → Providers**, enable **Anonymous sign-ins**. CORNERWORK uses an anonymous device identity, so friends do not need to create an email/password account.
4. In **Project Settings → API**, copy the **Project URL** and the **anon public** key.
5. Create `.env.local` next to `package.json`:

```bash
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_ANON_PUBLIC_KEY
```

6. Rebuild and deploy:

```bash
npm run deploy
```

The anon key is designed to be public in a browser app. Do **not** put the service-role key in this project or in `.env.local`.

Circle identities are stored in the browser. Clearing site data creates a new identity; current training data and friends do not transfer automatically. Request alerts appear in the app and as browser notifications while CORNERWORK is open; background push while the app is closed is not included.

## Privacy

No account is required and there is no analytics. Camera frames are processed on the device; a meal photo you choose to analyse goes to the AI provider you configured, for that one estimate only, and stays in the photo store only if you leave "Keep the photo with this meal" on. Calendar entries and training history stay in local storage on the device. If you join the Circle, your display card, aggregate training totals, private chats and crew content are stored in Supabase and shown only to accepted friends or crew members. Voice notes use a private bucket and short-lived signed links; their audio is deleted after 30 days. Online status and typing indicators are shared only inside each private chat with the people in it, and they clear as soon as the app closes. A cloud backup of your training history is optional, stored under your own Circle account and readable only by it. Progress photos never leave the device unless you export them to a photo backup file. Weekly pacts show a neutral count of who trained the target days, never a ranking. Alert settings and quiet hours live on your own profile; during quiet hours notifications are dropped rather than queued. Crew sessions can repeat weekly, export to your phone calendar, be edited or cancelled by the owner or a coach, show who is in, and be checked off afterwards with an optional note, a one-photo private technique shot and a coach reply. Crews can run a time poll instead of guessing session times, and the weekly plan can hold a different workout per day. Recent chats are cached on the device so they open without signal, and a morning digest replaces alerts that quiet hours held back. Messages can be edited by their sender for 24 hours and are marked as edited. Saving a Circle account also supports a password reset by email. Reports are readable only by the one account that claims owner review. "Delete my Circle data" removes your profile, chats, voice notes and crew membership from Supabase, hands any crew you own to its longest-standing member, and leaves training history on your device. There is no public feed.