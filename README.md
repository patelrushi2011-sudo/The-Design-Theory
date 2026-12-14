# The Design Theory — Full Stack

Express backend connected to **Supabase Postgres** (`@supabase/supabase-js` + `supabase/` migrations) with automatic local SQLite (`node:sqlite`, Node >= 22.13) fallback when `SUPABASE_SERVICE_ROLE_KEY` is unset. Serves the multi-page editorial frontend ([product-logo-lab-editorial.html](./product-logo-lab-editorial.html), [brand-logo-design.html](./brand-logo-design.html), [product-logo-design.html](./product-logo-design.html), [web-graphics-design.html](./web-graphics-design.html)).

## Run
```bash
npm install
npm start
```
Configure `.env` (see `.env.example`) with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (server-side secret key from **Supabase Dashboard → Project Settings → API Keys**).
Open http://localhost:3000

## Supabase Database & GitHub Integration
- Migration: `supabase/migrations/20261214054037_create_quotes_table.sql` (creates `public.quotes`, enables RLS, restricts direct `anon`/`authenticated` access, and grants explicit `service_role` privileges).
- In **Supabase Dashboard → Settings → Integrations → GitHub**: set **Working directory** to `.` and **Production branch name** to `main`.

## API
| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/quotes` | none (rate-limited, honeypot) | Submit a quote request |
| GET | `/api/admin/quotes?status=new` | Bearer `ADMIN_TOKEN` | List requests |
| PATCH | `/api/admin/quotes/:id` | Bearer `ADMIN_TOKEN` | Set status: `new`, `replied`, `won`, `archived` |
| DELETE | `/api/admin/quotes/:id` | Bearer `ADMIN_TOKEN` | Delete a request |
| GET | `/api/health` | none | Health + active storage (`supabase` or `sqlite`) |
