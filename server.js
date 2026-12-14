// The Design Theory backend — Express + Supabase Postgres (with local SQLite fallback)
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const { metric } = require('@vercel/functions');

const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  const explicitEnv = {
    PORT: process.env.PORT,
    ADMIN_TOKEN: process.env.ADMIN_TOKEN,
    DB_PATH: process.env.DB_PATH,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  };
  process.loadEnvFile(envPath);
  for (const [key, val] of Object.entries(explicitEnv)) {
    if (val !== undefined) process.env[key] = val;
  }
}

const PORT = process.env.PORT || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const DB_PATH = process.env.DB_PATH || (process.env.VERCEL ? path.join('/tmp', 'lab.db') : path.join(__dirname, 'data', 'lab.db'));
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SECRET_KEY ||
  ''
).trim();
const useSupabase = Boolean(SUPABASE_URL && SUPABASE_KEY);

let supabase = null;
let db = null;

if (useSupabase) {
  supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
} else {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec(`
  CREATE TABLE IF NOT EXISTS quotes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    company TEXT,
    service TEXT NOT NULL,
    budget TEXT,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    ip TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );`);
}

const SERVICES = ['brand-logo', 'product-logos', 'website-graphics', 'not-sure'];
const STATUSES = ['new', 'replied', 'won', 'archived'];

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '20kb' }));

// Basic security headers
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  next();
});

// Tiny in-memory rate limiter: max 5 submissions / 10 min / IP
const hits = new Map();
function rateLimit(req, res, next) {
  const now = Date.now(), win = 10 * 60 * 1000;
  const list = (hits.get(req.ip) || []).filter(t => now - t < win);
  if (list.length >= 5) return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  list.push(now); hits.set(req.ip, list); next();
}
setInterval(() => hits.clear(), 60 * 60 * 1000).unref();

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// ---- Public: submit a quote request ----
app.post('/api/quotes', rateLimit, async (req, res, next) => {
  const startedAt = performance.now();
  const storage = useSupabase ? 'supabase' : 'sqlite';
  let outcome = 'error';

  try {
    const b = req.body || {};
    if (b.website) {
      outcome = 'honeypot';
      return res.status(201).json({ ok: true }); // honeypot: silently drop bots
    }

    const data = {
      name: clean(b.name, 120),
      email: clean(b.email, 200).toLowerCase(),
      company: clean(b.company, 120),
      service: clean(b.service, 40),
      budget: clean(b.budget, 40),
      message: clean(b.message, 4000),
    };
    const errors = {};
    if (data.name.length < 2) errors.name = 'Please enter your name.';
    if (!EMAIL.test(data.email)) errors.email = 'Please enter a valid email.';
    if (!SERVICES.includes(data.service)) errors.service = 'Please choose a service.';
    if (data.message.length < 10) errors.message = 'Tell us a little more (10+ characters).';
    if (Object.keys(errors).length) {
      outcome = 'validation_error';
      return res.status(422).json({ error: 'Please fix the highlighted fields.', errors });
    }

    if (useSupabase) {
      const { data: inserted, error } = await supabase
        .from('quotes')
        .insert([{ ...data, ip: req.ip }])
        .select('id')
        .single();
      if (error) return next(error);
      outcome = 'success';
      return res.status(201).json({ ok: true, id: Number(inserted.id) });
    }

    const info = db.prepare(
      'INSERT INTO quotes (name,email,company,service,budget,message,ip) VALUES (?,?,?,?,?,?,?)'
    ).run(data.name, data.email, data.company, data.service, data.budget, data.message, req.ip);
    outcome = 'success';
    res.status(201).json({ ok: true, id: Number(info.lastInsertRowid) });
  } catch (err) {
    next(err);
  } finally {
    metric('quotes.submitted', 1, { outcome, storage });
    metric('quotes.duration_ms', performance.now() - startedAt, { outcome, storage });
  }
});

// ---- Admin (Bearer token) ----
function admin(req, res, next) {
  const given = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(given), b = Buffer.from(ADMIN_TOKEN);
  if (!ADMIN_TOKEN || a.length !== b.length || !crypto.timingSafeEqual(a, b))
    return res.status(401).json({ error: 'Unauthorized' });
  next();
}

app.get('/api/admin/quotes', admin, async (req, res, next) => {
  try {
    const status = clean(req.query.status, 20);
    if (useSupabase) {
      let query = supabase.from('quotes').select('*').order('id', { ascending: false });
      if (status) query = query.eq('status', status);
      const { data: rows, error } = await query;
      if (error) return next(error);
      return res.json({ count: rows.length, quotes: rows });
    }

    const rows = status
      ? db.prepare('SELECT * FROM quotes WHERE status=? ORDER BY id DESC').all(status)
      : db.prepare('SELECT * FROM quotes ORDER BY id DESC').all();
    res.json({ count: rows.length, quotes: rows });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/admin/quotes/:id', admin, async (req, res, next) => {
  try {
    const status = clean(req.body?.status, 20);
    if (!STATUSES.includes(status)) return res.status(422).json({ error: `status must be one of: ${STATUSES.join(', ')}` });
    const quoteId = Number(req.params.id);
    if (!Number.isInteger(quoteId) || quoteId <= 0) return res.status(404).json({ error: 'Not found' });

    if (useSupabase) {
      const { data: updated, error } = await supabase
        .from('quotes')
        .update({ status })
        .eq('id', quoteId)
        .select('id');
      if (error) return next(error);
      if (!updated || !updated.length) return res.status(404).json({ error: 'Not found' });
      return res.json({ ok: true });
    }

    const r = db.prepare('UPDATE quotes SET status=? WHERE id=?').run(status, quoteId);
    if (!r.changes) return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/admin/quotes/:id', admin, async (req, res, next) => {
  try {
    const quoteId = Number(req.params.id);
    if (!Number.isInteger(quoteId) || quoteId <= 0) return res.status(404).json({ error: 'Not found' });

    if (useSupabase) {
      const { data: deleted, error } = await supabase
        .from('quotes')
        .delete()
        .eq('id', quoteId)
        .select('id');
      if (error) return next(error);
      if (!deleted || !deleted.length) return res.status(404).json({ error: 'Not found' });
      return res.json({ ok: true });
    }

    const r = db.prepare('DELETE FROM quotes WHERE id=?').run(quoteId);
    if (!r.changes) return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/health', (req, res) => res.json({ ok: true, storage: useSupabase ? 'supabase' : 'sqlite' }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// ---- Explicit frontend static routes (avoids exposing server.js / .env / lab.db) ----
// Using static path literals ensures file tracers include all assets in Vercel Function bundles.
const FRONTEND_FILES = {
  '/': path.join(__dirname, 'product-logo-lab-editorial.html'),
  '/index.html': path.join(__dirname, 'product-logo-lab-editorial.html'),
  '/product-logo-lab-editorial.html': path.join(__dirname, 'product-logo-lab-editorial.html'),
  '/brand-logo-design': path.join(__dirname, 'brand-logo-design.html'),
  '/brand-logo-design.html': path.join(__dirname, 'brand-logo-design.html'),
  '/product-logo-design': path.join(__dirname, 'product-logo-design.html'),
  '/product-logo-design.html': path.join(__dirname, 'product-logo-design.html'),
  '/web-graphics-design': path.join(__dirname, 'web-graphics-design.html'),
  '/web-graphics-design.html': path.join(__dirname, 'web-graphics-design.html'),
  '/style.css': path.join(__dirname, 'style.css'),
  '/script.js': path.join(__dirname, 'script.js'),
};

express.static.mime.define({ 'image/avif': ['avif'] });

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

app.get(['/images', '/images/'], (req, res) => {
  const candidates = [path.join(__dirname, 'images'), path.join(__dirname, 'public', 'images')];
  const imagesDir = candidates.find((dir) => fs.existsSync(dir)) || candidates[0];
  const files = fs.existsSync(imagesDir)
    ? fs.readdirSync(imagesDir).filter((f) => /\.(png|jpe?g|webp|avif|svg|gif)$/i.test(f)).sort()
    : [];
  const items = files
    .map((name) => {
      const href = `/images/${encodeURIComponent(name)}`;
      const safe = escapeHtml(name);
      return `<a class="card" href="${href}" target="_blank" rel="noopener"><img src="${href}" alt="${safe}"><span>${safe}</span></a>`;
    })
    .join('');
  res.set('Cache-Control', 'no-store');
  res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>The Design Theory — All Pictures</title><style>body{margin:0;padding:32px;font:15px/1.5 system-ui,sans-serif;background:#faf8f4;color:#1a1816}header{display:flex;justify-content:space-between;align-items:center;margin-bottom:24px;border-bottom:1px solid #e3ded6;padding-bottom:14px}a{color:inherit;text-decoration:none}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:18px}.card{display:grid;gap:10px;padding:16px;background:#fff;border:1px solid #e3ded6}.card:hover{border-color:#c8452d}.card img{width:100%;height:180px;object-fit:contain;background:#f7f5f0}</style></head><body><header><strong>The Design Theory — Pictures (${files.length})</strong><a href="/">← Back to site</a></header><div class="grid">${items}</div></body></html>`);
});

app.use('/images', express.static(path.join(__dirname, 'images'), {
  maxAge: '1d',
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.avif')) res.setHeader('Content-Type', 'image/avif');
  },
}));

app.get('/favicon.svg', (req, res) => {
  res.type('image/svg+xml').send('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#faf8f4" stroke="#1a1816" stroke-width="3"/><text x="32" y="45" text-anchor="middle" font-family="Georgia,serif" font-size="38" fill="#1a1816">T</text></svg>');
});
app.get('/favicon.ico', (req, res) => res.status(204).end());

app.get(Object.keys(FRONTEND_FILES), (req, res) => {
  const filePath = FRONTEND_FILES[req.path];
  res.set('Cache-Control', 'no-store');
  res.sendFile(filePath);
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.status === 400 ? 'Bad request' : 'Server error' });
});

if (require.main === module) {
  app.listen(PORT, () =>
    console.log(`The Design Theory running on http://localhost:${PORT} (storage: ${useSupabase ? 'supabase' : 'sqlite'})`)
  );
}

module.exports = app;
