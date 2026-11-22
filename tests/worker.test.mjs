/* Test vum Admin-Worker ouni Cloudflare: GitHub gëtt nogemaach.  node tests/worker.test.mjs */
import assert from 'node:assert/strict';
import worker, { hashPassword, verifyPassword, contentFile } from '../worker/index.js';

const ORIGIN = 'https://www.blackstar-mersch.lu';
const env = {
  GITHUB_TOKEN: 't', SESSION_SECRET: 'geheim-geheim-geheim', GITHUB_REPO: 'nave-lu/blackstar-mersch-website', GITHUB_BRANCH: 'main',
  ALLOWED_ORIGINS: ORIGIN, ADMIN_USERS: JSON.stringify({ comite: await hashPassword('richteg-passwuert-123') }),
};
const call = (path, body, extra = {}) => worker.fetch(new Request('https://w.example' + path, {
  method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(body || {}) }), env);

// GitHub nomaachen
const calls = [];
let refConflicts = 0;
globalThis.fetch = async (url, init = {}) => {
  calls.push([init.method || 'GET', url.replace('https://api.github.com/repos/nave-lu/blackstar-mersch-website', ''), init.body ? JSON.parse(init.body) : null]);
  const p = url.split('/repos/nave-lu/blackstar-mersch-website')[1];
  const ok = (d) => new Response(JSON.stringify(d), { status: 200 });
  if (p === '/git/ref/heads/main') return ok({ object: { sha: 'base' } });
  if (p === '/git/commits/base') return ok({ tree: { sha: 'tree0' } });
  if (p === '/git/blobs') return ok({ sha: 'blob' + calls.length });
  if (p === '/git/trees') return ok({ sha: 'tree1' });
  if (p === '/git/commits') return ok({ sha: 'commit1' });
  if (p === '/git/refs/heads/main') { if (refConflicts-- > 0) return new Response('{"message":"not ff"}', { status: 422 }); return ok({}); }
  return new Response('{}', { status: 404 });
};

assert.ok(await verifyPassword('abc-def-ghi-jkl', await hashPassword('abc-def-ghi-jkl')));
assert.ok(!(await verifyPassword('falsch', await hashPassword('abc-def-ghi-jkl'))));

// CORS
let r = await worker.fetch(new Request('https://w.example/api/login', { method: 'OPTIONS', headers: { Origin: ORIGIN } }), env);
assert.equal(r.status, 204); assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGIN);
r = await worker.fetch(new Request('https://w.example/api/login', { method: 'POST', headers: { Origin: 'https://boes.example' }, body: '{}' }), env);
assert.equal(r.status, 403);

// Login
r = await call('/api/login', { user: 'comite', pass: 'falsch' }); assert.equal(r.status, 401);
r = await call('/api/login', { user: 'Comite ', pass: 'richteg-passwuert-123' }); assert.equal(r.status, 200);
const { token } = await r.json(); assert.ok(token);

// ouni Token keen Publish
r = await call('/api/publish', { content: {} }); assert.equal(r.status, 401);
r = await call('/api/publish', { content: {} }, { Authorization: 'Bearer ' + token.slice(0, -2) + 'xx' }); assert.equal(r.status, 401);
r = await call('/api/session', {}, { Authorization: 'Bearer ' + token }); assert.equal((await r.json()).user, 'comite');

// falsch Fotoen refuséieren
r = await call('/api/publish', { content: {}, files: [{ path: '../index.html', data: 'AAAA' }] }, { Authorization: 'Bearer ' + token });
assert.equal(r.status, 400);

// Publish: ee Commit mat Bild + content.js, och no engem Konflikt
refConflicts = 1;
r = await call('/api/publish', { content: { texts: { lu: { 'hero.sub': 'Hallo </script>' } }, savedAt: '2026-11-22T10:00:00Z' },
  files: [{ path: 'assets/uploads/0123456789abcdef.webp', data: 'UklGRg==' }] }, { Authorization: 'Bearer ' + token });
assert.equal(r.status, 200, await r.clone().text());
const trees = calls.filter((c) => c[1] === '/git/trees');
const paths = trees.at(-1)[2].tree.map((t) => t.path);
assert.deepEqual(paths, ['assets/uploads/0123456789abcdef.webp', 'assets/edit/content.js']);
assert.ok(calls.filter((c) => c[1] === '/git/refs/heads/main').length === 2, 'Konflikt => nach eng Kéier');
const msg = calls.filter((c) => c[1] === '/git/commits' && c[0] === 'POST').at(-1)[2].message;
assert.match(msg, /comite/);

// content.js ass gëltegt JS a schléisst keen <script> op
const js = contentFile({ a: '</script><b>' });
assert.ok(!js.includes('</script>'));
const box = {}; new Function('window', js)(box); assert.equal(box.BSM_PUBLISHED.a, '</script><b>');

console.log('worker: alles ok');
