/* ===========================================================================
   Black Star Mersch - Admin-Worker (Cloudflare). Muster wéi Rondpoint.

   POST /api/login    {user, pass}            -> {token}
   POST /api/session                          -> {ok, user}
   POST /api/logout                           -> {ok}
   POST /api/publish  {content, files[]}      -> {ok, commit}
        Bearer-Token. Schreift assets/edit/content.js an déi eropgeluede Fotoen
        (assets/uploads/…) als EEN Commit an d'GitHub-Repo. GitHub Pages weist
        de neie Stand no ~1 Minutt.

   Secrets (Dashboard → Worker → Settings → Variables and Secrets, Typ Secret):
     GITHUB_TOKEN    Fine-grained Token, nëmmen dëst Repo, "Contents: Read and write"
     SESSION_SECRET  laange Zoufallswäert (openssl rand -base64 48)
     ADMIN_USERS     JSON {"numm": "pbkdf2$…"}  (node scripts/admin-user.mjs)
   Variablen (wrangler.jsonc): GITHUB_REPO, GITHUB_BRANCH, ALLOWED_ORIGINS
   =========================================================================== */

/* Alternativ zum direkten Späicheren iwwer GitHub (Standard, kuck ADMIN.md). */
const enc = new TextEncoder();
const MAX_CONTENT = 1_500_000;     // Bytes JSON
const MAX_FILE = 4_000_000;        // Bytes pro Bild (base64)
const MAX_FILES = 40;
const SESSION_HOURS = 12;
const FILE_RE = /^assets\/uploads\/[a-f0-9]{16}\.(webp|png|jpg)$/;

/* ---------------- Hëllefen ---------------- */
const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

function cors(req, env) {
  const origin = req.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin);
  return ok ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  } : { Vary: 'Origin' };
}
function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status: status || 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });
}
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i];
  return r === 0;
}

/* ---------------- Passwierder (PBKDF2-SHA256) ---------------- */
export async function hashPassword(pass, salt, iterations = 100000) {
  salt = salt || crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return `pbkdf2$${iterations}$${b64url(salt)}$${b64url(bits)}`;
}
export async function verifyPassword(pass, stored) {
  const [kind, it, salt, hash] = String(stored || '').split('$');
  if (kind !== 'pbkdf2' || !it || !salt || !hash) return false;
  const again = await hashPassword(pass, fromB64(salt), Number(it));
  return timingSafeEqual(enc.encode(again), enc.encode(stored));
}

/* ---------------- Sessioun (signéierten Token) ---------------- */
async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}
export async function makeToken(env, user) {
  const body = b64url(enc.encode(JSON.stringify({ u: user, exp: Date.now() + SESSION_HOURS * 3600e3 })));
  return `${body}.${await hmac(env.SESSION_SECRET, body)}`;
}
export async function readToken(env, req) {
  const m = /^Bearer\s+(.+)$/.exec(req.headers.get('Authorization') || '');
  if (!m || !env.SESSION_SECRET) return null;
  const [body, sig] = m[1].split('.');
  if (!body || !sig) return null;
  const good = await hmac(env.SESSION_SECRET, body);
  if (!timingSafeEqual(enc.encode(good), enc.encode(sig))) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(fromB64(body)));
    if (!p.u || p.exp < Date.now()) return null;
    const users = JSON.parse(env.ADMIN_USERS || '{}');
    return users[p.u] ? p.u : null;          // geläscht Konto = ofgemellt
  } catch { return null; }
}

/* ---------------- GitHub (ee Commit) ---------------- */
async function gh(env, path, init) {
  const r = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'blackstar-admin-worker', 'X-GitHub-Api-Version': '2022-11-28', ...(init && init.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`GitHub ${r.status}: ${data.message || ''}`); e.status = r.status; throw e; }
  return data;
}
export function contentFile(content) {
  return '/* Verëffentlechte Ännerungen aus dem Admin-Beräich. Dës Datei schreift de Worker beim\n' +
    '   Späicheren (ee Commit); net vun Hand änneren. Eidel = d\'Säit wéi gebaut. */\n' +
    'window.BSM_PUBLISHED = ' + JSON.stringify(content).replace(/</g, '\\u003c') + ';\n';
}
export async function commitAll(env, user, content, files) {
  const branch = env.GITHUB_BRANCH || 'main';
  for (let attempt = 0; attempt < 3; attempt++) {
    const ref = await gh(env, `/git/ref/heads/${branch}`);
    const parent = await gh(env, `/git/commits/${ref.object.sha}`);
    const tree = [];
    for (const f of files) {
      const blob = await gh(env, '/git/blobs', { method: 'POST', body: JSON.stringify({ content: f.data, encoding: 'base64' }) });
      tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const cblob = await gh(env, '/git/blobs', { method: 'POST', body: JSON.stringify({ content: contentFile(content), encoding: 'utf-8' }) });
    tree.push({ path: 'assets/edit/content.js', mode: '100644', type: 'blob', sha: cblob.sha });
    const t = await gh(env, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: parent.tree.sha, tree }) });
    const c = await gh(env, '/git/commits', { method: 'POST', body: JSON.stringify({
      message: `Website-Admin: Ännerunge vum ${user}`, tree: t.sha, parents: [ref.object.sha] }) });
    try {
      await gh(env, `/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: c.sha, force: false }) });
      return c.sha;
    } catch (e) {
      if (e.status !== 422 || attempt === 2) throw e;   // z. B. de Spiller-Bot huet grad gepusht: nach eng Kéier
    }
  }
}

/* ---------------- Ufroen ---------------- */
const failures = new Map();   // einfache Bremse pro IP (pro Worker-Instanz)
function tooMany(ip) {
  const f = failures.get(ip);
  if (!f) return false;
  if (Date.now() - f.t > 15 * 60e3) { failures.delete(ip); return false; }
  return f.n >= 8;
}

async function handle(req, env) {
  const url = new URL(req.url);
  const h = cors(req, env);
  if (req.method === 'OPTIONS') return new Response(null, { status: h['Access-Control-Allow-Origin'] ? 204 : 403, headers: h });
  if (req.method !== 'POST' || !url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404, h);
  if (!h['Access-Control-Allow-Origin']) return json({ error: 'Origin not allowed' }, 403, h);

  if (url.pathname === '/api/login') {
    const ip = req.headers.get('CF-Connecting-IP') || 'x';
    if (tooMany(ip)) return json({ error: 'Zu viele Versuche' }, 429, h);
    const { user, pass } = await req.json().catch(() => ({}));
    const users = JSON.parse(env.ADMIN_USERS || '{}');
    const name = String(user || '').trim().toLowerCase();
    const ok = !!users[name] && await verifyPassword(String(pass || ''), users[name]);
    if (!ok) {
      const f = failures.get(ip) || { n: 0, t: Date.now() };
      f.n++; failures.set(ip, f);
      await new Promise((r) => setTimeout(r, 500));
      return json({ error: 'Falsche Anmeldung' }, 401, h);
    }
    failures.delete(ip);
    return json({ token: await makeToken(env, name) }, 200, h);
  }
  if (url.pathname === '/api/logout') return json({ ok: true }, 200, h);

  const user = await readToken(env, req);
  if (!user) return json({ error: 'Nicht angemeldet' }, 401, h);
  if (url.pathname === '/api/session') return json({ ok: true, user }, 200, h);

  if (url.pathname === '/api/publish') {
    const raw = await req.text();
    if (raw.length > MAX_CONTENT + MAX_FILES * MAX_FILE) return json({ error: 'Zu groß' }, 413, h);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: 'Ungültig' }, 400, h); }
    const content = body && body.content;
    const files = Array.isArray(body && body.files) ? body.files : [];
    if (!content || typeof content !== 'object' || Array.isArray(content)) return json({ error: 'Inhalt fehlt' }, 400, h);
    if (JSON.stringify(content).length > MAX_CONTENT) return json({ error: 'Inhalt zu groß' }, 413, h);
    if (files.length > MAX_FILES) return json({ error: 'Zu viele Fotos auf einmal' }, 413, h);
    for (const f of files) {
      if (!f || !FILE_RE.test(f.path) || typeof f.data !== 'string' || f.data.length > MAX_FILE || !/^[A-Za-z0-9+/=]+$/.test(f.data)) {
        return json({ error: 'Ungültiges Foto' }, 400, h);
      }
    }
    try {
      const sha = await commitAll(env, user, content, files);
      return json({ ok: true, commit: sha }, 200, h);
    } catch (e) {
      return json({ error: 'Speichern bei GitHub fehlgeschlagen (' + e.message + ')' }, 502, h);
    }
  }
  return json({ error: 'Not found' }, 404, h);
}

export default {
  fetch(req, env) {
    return handle(req, env).catch((e) => json({ error: 'Serverfehler: ' + e.message }, 500, cors(req, env)));
  },
};
