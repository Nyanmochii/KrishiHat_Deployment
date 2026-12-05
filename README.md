# KrishiHat V3

Crop prices, farming advice and expert answers for farmers in Bangladesh. Information only: no buying or selling.

```
Deployment/
├─ client/            Website (HTML, CSS, JS)           -> deployed on Vercel (project 1)
│  ├─ index.html
│  ├─ vercel.json     forwards /api/* to the server project
│  ├─ css/styles.css
│  ├─ js/             config.js, icons.js, api.js, app.js
│  └─ assets/         images, favicon
├─ server/            API (Node.js + Express)           -> deployed on Vercel (project 2)
│  ├─ index.js        routes and permissions
│  ├─ auth.js         bcrypt passwords, JWT login, role guards
│  ├─ store.js        every Supabase query lives here
│  ├─ validate.js     input checks
│  ├─ data.js         demo data and `npm run seed`
│  ├─ package.json
│  └─ .env.example    copy to .env
├─ supabase/
│  └─ schema.sql      database tables (run once in Supabase)
├─ .gitignore
└─ README.md
```

How the pieces connect: **Browser → Vercel (client) → `/api` rewrite → Vercel (server) → Supabase (database)**.
The browser never sees the database key. All permission checks run on the server.

---

## 1. Run it on your computer (optional but recommended first)

1. Install Node.js 18 or newer.
2. Do Part 2 below (Supabase) so you have a database and keys.
3. In a terminal:
   ```bash
   cd server
   cp .env.example .env        # then open .env and fill in the values
   npm install
   npm run seed                # one time: creates the demo accounts and sample data
   npm run dev
   ```
4. Open http://localhost:4000. In local mode the server also serves the website from `../client`.

## 2. Supabase (database)

1. Go to supabase.com, create a project, and save the database password somewhere safe.
2. Open **SQL Editor → New query**, paste all of `supabase/schema.sql`, click **Run**. This creates 10 tables and turns on Row Level Security.
3. Open **Project Settings → API** and copy:
   - **Project URL** → `SUPABASE_URL`
   - **service_role** key (or the new **secret** key) → `SUPABASE_SERVICE_ROLE_KEY`
4. Put these two values in `server/.env` and run `npm run seed` once (step 1.3). Check **Table Editor**: `users` should show 4 rows.

## 3. GitHub

```bash
cd Deployment
git init
git add .
git commit -m "KrishiHat V3"
git branch -M main
git remote add origin https://github.com/<your-username>/krishihat-v3.git
git push -u origin main
```
Check on GitHub that **`.env` is NOT in the repository** (only `.env.example` should be).

## 4. Vercel: deploy the server first

1. vercel.com → **Add New → Project** → import the GitHub repo.
2. **Root Directory:** `server`. Framework Preset: **Other**. Leave build settings empty.
3. **Environment Variables** (Production): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `JWT_EXPIRES_IN` (`7d`).
4. Deploy. Open `https://<server-project>.vercel.app/api/health`. You should see `{"ok":true,...}`.
   Use the project's main domain (`<server-project>.vercel.app`), not a long per-deployment URL. If you see a Vercel login page, turn off **Deployment Protection** for production in Project Settings.

## 5. Vercel: deploy the client

1. Open `client/vercel.json` and replace `YOUR-SERVER-PROJECT.vercel.app` with your real server domain from step 4. Commit and push.
2. Vercel → **Add New → Project** → import the **same** repo again.
3. **Root Directory:** `client`. Framework Preset: **Other**. No build command, no output directory.
4. Deploy. Open the URL: that is your live site. Test: Prices, Library, Login (try the demo buttons).

Every `git push` to `main` redeploys both projects automatically.

## 6. Before you share it publicly

- **Demo accounts:** the login page shows one-click buttons for demo users (`rahim@example.com`, `karim@example.com`, `salma@example.com` use `demo123`; the admin `admin@krishihat.com` uses `admin123`). These passwords are public. For a real launch set `DEMO_LOGIN: false` in `client/js/config.js`, then change or delete the demo users in Supabase (Table Editor → `users`).
- Rotate `JWT_SECRET` if it ever leaks (this logs everyone out).
- Never put the service_role key in `client/`.

## Feature map (everything in the V3 prototype)

| Feature | Who | Where it lives |
|---|---|---|
| Home, hero, stats, announcements banner | All | `client/js/app.js` (`home`), `GET /api/state` |
| Register (Farmer / Officer) and login by email or phone | All | `POST /api/auth/register`, `/auth/login` |
| Role-based menus; deactivated accounts blocked | All | `NAV` in app.js, `auth.js` |
| Market prices table, filters (crop, district, date) | All | `prices` view |
| Trend arrow, sparkline, history chart, district comparison | All | `prices` view (last 7 prices per market) |
| Admin adds / updates prices | Admin | `POST /api/prices` |
| Price alerts (above / below, optional district) and notification | Farmer | `/api/alerts`, fired from `POST /api/prices` |
| Advisory library: search, crop filter | All | `lib` view |
| Publish a guide (farmers notified) | Officer | `POST /api/articles` |
| Save guides, "Saved only" filter | Farmer | `POST /api/bookmarks/:id` |
| Ask an Expert with optional photo | Farmer | `POST /api/questions` |
| Answer questions (asker notified) | Officer | `POST /api/questions/:id/answers` |
| Mark answer Helpful (closes question, officer notified), close question | Farmer | `/questions/:id/helpful`, `/close` |
| My Crops diary with day count and harvest countdown | Farmer | `/api/crops` |
| 7-day harvest reminder notification (once per crop) | Farmer | `store.harvestReminders`, runs at login |
| Crop calendar (sow / harvest months) | All | `cal` view |
| Agricultural office directory, district filter | All | `off` view |
| Add / edit / delete offices | Admin | `/api/offices` |
| Notifications bell, unread count, mark read | All | `/api/notifications/read` |
| Reports (counts and charts) | Admin | `store.report` |
| Users list, activate / deactivate | Admin | `PATCH /api/users/:id/active` |
| Announcements (shown on home, sent to every user) | Admin | `/api/announcements` |
| Password hashing, token login, rate limiting, input validation | All | `auth.js`, `validate.js`, `index.js` |

## Troubleshooting

- **Site loads but data is empty / "Cannot reach the server":** `client/vercel.json` still has the placeholder, or the server project is missing env vars. Test `/api/health` on the server domain.
- **500 "Something went wrong":** open the server project's **Logs** in Vercel; usually a wrong `SUPABASE_URL` or key.
- **`Seed skipped`:** the `users` table already has rows. Delete them in Supabase to re-seed.
- **Changed an environment variable:** redeploy the project (Deployments → ⋯ → Redeploy).
