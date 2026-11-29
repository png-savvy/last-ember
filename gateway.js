#!/usr/bin/env node
// Last Ember - session gateway, for hosting the game where strangers can reach it (see README "Hosting").
// One address, many separate games: a visitor starts a session and gets a 5-letter code; anyone with the code joins that
// game and nobody else's. Each session is its own copy of server.js (a child process on 127.0.0.1 with its own saves),
// so one session can never see, slow down or crash another. The session is remembered in a cookie, which lets every
// page and script of the game stay exactly as it is.
//   PORT (4500)  DATA_DIR (./data)  PUBLIC_URL (https://ember.example.com; else taken from the request)
//   BASE_PATH (/last-ember: serve under that folder of a shared site)  CODE_LEN (5, 4 to 10)  CREATE_PER_10MIN (15)  MAX_ROOMS (6)  MAX_PLAYERS (8 per session)  ROOM_IDLE_MIN (20: an empty session is saved and stopped)
//   ROOM_KEEP_DAYS (30: a stopped session's code and saves are kept this long)  CREATE_KEY (if set, needed to START a
//   session; joining only ever needs the code)  TRUST_PROXY=1 (behind a reverse proxy / tunnel: read X-Forwarded-*)
'use strict';
const http = require('http'), net = require('net'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { fork } = require('child_process');
const int = (v, d) => { const n = parseInt(v, 10); return n > 0 ? n : d; };
const PORT = int(process.env.PORT, 4500), DATA = process.env.DATA_DIR || path.join(__dirname, 'data'), ROOMS_DIR = path.join(DATA, 'rooms');
const MAX_ROOMS = int(process.env.MAX_ROOMS, 6), MAX_PLAYERS = int(process.env.MAX_PLAYERS, 8), IDLE_MS = int(process.env.ROOM_IDLE_MIN, 20) * 60000;
const KEEP_MS = int(process.env.ROOM_KEEP_DAYS, 30) * 86400000, TRUST_PROXY = process.env.TRUST_PROXY === '1';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, ''), CREATE_KEY = process.env.CREATE_KEY || '';
const CODE_LEN = Math.min(10, Math.max(4, int(process.env.CODE_LEN, 5)));           // owner's choice: short codes, easy to read out
const MAX_SOCKS = 24, MAX_SOCKS_IP = 16, ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', CODE_RE = new RegExp('^[A-HJ-NP-Z2-9]{' + CODE_LEN + '}$');
const CREATE_MAX = int(process.env.CREATE_PER_10MIN, 15);         // sessions one address may start in ten minutes (MAX_ROOMS still caps how many run)
const PAGES = new Set(['', 'screen', 'pad', 'play']);
// BASE_PATH=/last-ember serves the whole thing under that folder of a shared site (games.example.com/last-ember/):
// the prefix is taken off on the way in and put back on every link, redirect, cookie and page on the way out.
const BASE = /^\/[a-z0-9][a-z0-9-]{0,40}$/.test(process.env.BASE_PATH || '') ? process.env.BASE_PATH : '';
const rooms = new Map();               // code -> { code, child, port, ready, socks, idleAt }
let nextPort = 4600;
fs.mkdirSync(ROOMS_DIR, { recursive: true });

const newCode = () => { for (;;) { let c = ''; for (let i = 0; i < CODE_LEN; i++) c += ALPHA[crypto.randomInt(ALPHA.length)]; if (!rooms.has(c) && !fs.existsSync(path.join(ROOMS_DIR, c))) return c; } };
const ipOf = (req) => { const f = TRUST_PROXY && (req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()); return String(f || req.socket.remoteAddress || '?'); };
const httpsOf = (req) => (TRUST_PROXY && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https') || /^https:/.test(PUBLIC_URL);
const baseOf = (req) => PUBLIC_URL || ((httpsOf(req) ? 'https' : 'http') + '://' + String(req.headers.host || 'localhost:' + PORT).replace(/[^\w.\-:\[\]]/g, ''));
const cookieRoom = (req) => { const m = /(?:^|;\s*)le_room=([A-Z2-9]{4,10})(?:;|$)/.exec(String(req.headers.cookie || '')); return m && CODE_RE.test(m[1]) ? m[1] : ''; };
const setCookie = (req, code) => 'le_room=' + code + '; Path=' + (BASE || '/') + '; HttpOnly; SameSite=Lax; Max-Age=' + (code ? 2592000 : 0) + (httpsOf(req) ? '; Secure' : '');
// simple per-address budgets: what an address may do in a window
const budgets = { create: new Map(), guess: new Map() };
const over = (kind, ip, max, windowMs) => { const b = budgets[kind].get(ip); return !!b && Date.now() - b.t <= windowMs && b.n >= max; };
// Guessing codes: 30 wrong ones in 10 minutes and that address is refused ANY code (right or wrong) until the window
// ends, whichever way it tries them (the join link, or a hand-made cookie on any request or socket).
const GUESS_MAX = 30, GUESS_MS = 600000;
const guessLocked = (ip) => over('guess', ip, GUESS_MAX, GUESS_MS), guessMiss = (ip) => { spend('guess', ip, GUESS_MAX, GUESS_MS); };
let warnedProxy = false;
function spend(kind, ip, max, windowMs) {
  const now = Date.now(), b = budgets[kind].get(ip);
  if (!b || now - b.t > windowMs) { budgets[kind].set(ip, { t: now, n: 1 }); return true; }
  return ++b.n <= max;
}
setInterval(() => { const now = Date.now(); for (const k of Object.keys(budgets)) for (const [ip, b] of budgets[k]) if (now - b.t > 3600000) budgets[k].delete(ip); }, 600000).unref();

function openRoom(code, base, attempt) {
  if (rooms.has(code)) return rooms.get(code).ready;
  const dir = path.join(ROOMS_DIR, code), port = nextPort++; if (nextPort > 4990) nextPort = 4600;
  fs.mkdirSync(dir, { recursive: true });
  const child = fork(path.join(__dirname, 'server.js'), [], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    env: Object.assign({}, process.env, { PORT: String(port), HOST: '127.0.0.1', LIVE: '0', LE_ROOM: code, SAVE_DIR: path.join(dir, 'saves'), LOG_DIR: path.join(dir, 'logs'),
      PUBLIC_URL: base + BASE + '/j/' + code, MAX_PLAYERS: String(MAX_PLAYERS), MAX_CONNS: String(MAX_SOCKS), CREATE_KEY: '' }) });
  const room = { code, child, port, socks: new Set(), idleAt: Date.now(), startedAt: Date.now(), used: false, up: false };
  room.ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { reject(new Error('timeout')); try { child.kill('SIGKILL'); } catch (e) { /* gone */ } }, 10000);
    child.on('message', (m) => { if (m && m.t === 'listening') { clearTimeout(timer); room.up = true; resolve(room); } });
    child.on('exit', () => {
      clearTimeout(timer);
      for (const s of room.socks) try { s.destroy(); } catch (e) { /* ignore */ }
      if (rooms.get(code) === room) rooms.delete(code);
      // a session nobody saved a run in leaves nothing behind: its code stops existing
      let kept = false; try { kept = fs.readdirSync(path.join(dir, 'saves')).some((f) => /\.json$/.test(f)); } catch (e) { /* no saves */ }
      try { if (kept) fs.writeFileSync(path.join(dir, 'last'), String(Date.now())); else if (room.up) fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
      if (!room.up) { if ((attempt || 0) < 4) openRoom(code, base, (attempt || 0) + 1).then(resolve, reject); else reject(new Error('could not start')); }   // port taken: try the next
    });
  });
  room.ready.catch(() => {});
  rooms.set(code, room);
  console.log(new Date().toISOString(), 'session', code, 'started (' + rooms.size + '/' + MAX_ROOMS + ')');
  return room.ready;
}
// a code is good while its session runs, or while its folder is kept (then it is started again, capacity allowing)
const known = (code) => rooms.has(code) || fs.existsSync(path.join(ROOMS_DIR, code));
async function roomFor(code, req) {
  if (!code || !CODE_RE.test(code)) return null;
  if (rooms.has(code)) return rooms.get(code).ready.catch(() => null);
  if (!fs.existsSync(path.join(ROOMS_DIR, code)) || rooms.size >= MAX_ROOMS) return null;
  return openRoom(code, baseOf(req)).catch(() => null);
}
setInterval(() => {                    // an empty session is told to save and stop; old folders are cleared out
  const now = Date.now();
  for (const r of rooms.values()) if (r.up && !r.socks.size && now - r.idleAt > (r.used ? IDLE_MS : Math.min(IDLE_MS, 180000))) {     // started and never opened: 3 minutes
    console.log(new Date().toISOString(), 'session', r.code, 'idle: stopped'); try { r.child.kill('SIGTERM'); } catch (e) { /* gone */ } }
  try { for (const d of fs.readdirSync(ROOMS_DIR)) { if (!CODE_RE.test(d) || rooms.has(d)) continue; const dir = path.join(ROOMS_DIR, d); let t = 0; try { t = fs.statSync(path.join(dir, 'last')).mtimeMs; } catch (e) { t = fs.statSync(dir).mtimeMs; }
    if (now - t > KEEP_MS) fs.rmSync(dir, { recursive: true, force: true }); } } catch (e) { /* next time */ }
}, 30000).unref();

const HEAD = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',   /* not no-referrer: browsers then send "Origin: null" with the form and /new refuses it */ 'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'" };
function landing(req, res, status, msg) {
  const cur = cookieRoom(req), here = cur && known(cur);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Last Ember</title><style>
html,body{margin:0;min-height:100%;background:#0b0d12;color:#e8ecf1;font-family:"Segoe UI",system-ui,sans-serif}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;box-sizing:border-box;text-align:center}
h1{margin:0;font:900 46px Impact,"Arial Black",sans-serif;letter-spacing:.06em;color:#ffb54a}p{margin:0;color:#9aa6b5;max-width:420px;line-height:1.45}
form{display:flex;flex-direction:column;gap:10px;width:min(360px,88vw);padding:18px;border-radius:14px;background:#141922;border:1px solid #2a3340}
h2{margin:0 0 2px;font-size:15px;letter-spacing:.12em;color:#cfd6dd}
input{padding:13px;border-radius:10px;border:2px solid #3a4352;background:#0b0d12;color:#fff;font-size:20px;text-align:center}
input[name=code]{font:800 28px ui-monospace,Consolas,monospace;letter-spacing:.22em;text-transform:uppercase}
button,a.b{padding:14px;border-radius:10px;border:0;font-weight:800;font-size:17px;cursor:pointer;background:#ffb54a;color:#1a1206;text-decoration:none;display:block}
button.s{background:#2a3340;color:#e8ecf1}.err{color:#ff8a7a;font-weight:700}small{color:#6f7b8a}
</style></head><body><h1>LAST EMBER</h1><p>Couch co-op zombie defense. One screen, phones as controllers.</p>
${msg ? '<p class="err">' + msg + '</p>' : ''}
${here ? '<form method="get" action="/"><h2>YOUR SESSION: ' + cur + '</h2><button>Back to the game</button><a class="b" style="background:#2a3340;color:#e8ecf1" href="/leave">Leave this session</a></form>' : ''}
<form method="get" action="/join"><h2>JOIN A SESSION</h2><input name="code" maxlength="${CODE_LEN}" minlength="${CODE_LEN}" required autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CODE"><button>Join</button></form>
<form method="post" action="/new"><h2>START A NEW SESSION</h2>${CREATE_KEY ? '<input name="key" type="password" required placeholder="Host password" style="font-size:16px">' : ''}
<button name="mode" value="screen">Host on this screen (TV, laptop)</button><button class="s" name="mode" value="pad">Host from this phone</button>
<small>You get a ${CODE_LEN}-letter code. Anyone you give it to can join; nobody else can.</small></form></body></html>`;
  res.writeHead(status || 200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, HEAD)); res.end(html.replace(/\b(action|href)="\//g, '$1="' + BASE + '/'));
}
const redirect = (res, to, cookie) => { const h = Object.assign({ Location: BASE + to }, HEAD); if (cookie !== undefined) h['Set-Cookie'] = cookie; res.writeHead(303, h); res.end(); };
const sameSite = (req) => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host || (!!PUBLIC_URL && new URL(o).host === new URL(PUBLIC_URL).host); } catch (e) { return false; } };
const keyOk = (k) => { if (!CREATE_KEY) return true; const a = crypto.createHash('sha256').update(String(k || '')).digest(), b = crypto.createHash('sha256').update(CREATE_KEY).digest(); return crypto.timingSafeEqual(a, b); };

async function handle(req, res) {
  let url; try { url = new URL(req.url, 'http://x'); } catch (e) { res.writeHead(400); res.end(); return; }
  let p = url.pathname; const ip = ipOf(req);
  if (p === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok ' + rooms.size); return; }
  // Published on https but reached over plain http: send the visitor to https. (On http the browser refuses the
  // session cookie, which is marked Secure, so "start a session" would just come back to this page.)
  if (TRUST_PROXY && /^https:/.test(PUBLIC_URL) && (req.method === 'GET' || req.method === 'HEAD')) {
    const cf = /"scheme":"(https?)"/.exec(String(req.headers['cf-visitor'] || '')), scheme = cf ? cf[1] : String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    if (scheme === 'http' && (cf || !req.headers['cf-connecting-ip'])) { res.writeHead(308, Object.assign({ Location: PUBLIC_URL + req.url }, HEAD)); res.end(); return; }
  }
  if (BASE) { if (p === BASE) return redirect(res, '/'); if (!p.startsWith(BASE + '/')) { res.writeHead(404, HEAD); res.end('Not found'); return; } p = p.slice(BASE.length); }
  const inner = req.url.slice(BASE.length);
  if (!TRUST_PROXY && !warnedProxy && (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'])) { warnedProxy = true; console.warn('WARNING: requests are arriving through a proxy but TRUST_PROXY is not 1: every visitor looks like one address, so limits will hit everyone at once.'); }
  if (p === '/lobby') return landing(req, res);
  if (p === '/leave') return redirect(res, '/lobby', setCookie(req, ''));
  if (p === '/join') { const c = String(url.searchParams.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return CODE_RE.test(c) ? redirect(res, '/j/' + c) : landing(req, res, 400, 'A session code is ' + CODE_LEN + ' letters or digits.'); }
  const jm = /^\/j\/([A-Za-z0-9]{4,10})(?:\/([a-z]*))?\/?$/.exec(p);
  if (jm) {
    const code = jm[1].toUpperCase(), page = PAGES.has(jm[2] || '') ? (jm[2] || '') : '';
    if (guessLocked(ip)) { res.writeHead(429, HEAD); res.end('Too many wrong codes. Wait ten minutes.'); return; }
    if (!CODE_RE.test(code) || !known(code)) { guessMiss(ip); return landing(req, res, 404, 'No session has that code.'); }
    if (!(await roomFor(code, req))) return landing(req, res, 503, 'That session is asleep and every slot is busy. Try again in a little while.');
    return redirect(res, '/' + page, setCookie(req, code));
  }
  if (p === '/new') {
    if (req.method !== 'POST' || !sameSite(req)) { res.writeHead(405, HEAD); res.end(); return; }
    let body = ''; for await (const ch of req) { body += ch; if (body.length > 2048) { res.writeHead(413, HEAD); res.end(); return; } }
    const f = new URLSearchParams(body);
    if (!spend('create', ip, CREATE_MAX, 600000)) return landing(req, res, 429, 'You have started several sessions already. Wait a few minutes.');
    if (!keyOk(f.get('key'))) return landing(req, res, 403, 'Wrong host password.');
    if (rooms.size >= MAX_ROOMS) return landing(req, res, 503, 'Every session slot is in use (' + MAX_ROOMS + '). Try again later.');
    const code = newCode();
    try { await openRoom(code, baseOf(req)); } catch (e) { return landing(req, res, 500, 'The session could not be started.'); }
    return redirect(res, f.get('mode') === 'pad' ? '/pad' : '/screen', setCookie(req, code));
  }
  // everything else is the game itself, served by the visitor's own session
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, HEAD); res.end(); return; }
  const want = cookieRoom(req);
  if (want && guessLocked(ip)) { res.writeHead(429, HEAD); res.end('Too many wrong codes. Wait ten minutes.'); return; }
  if (want && !known(want)) guessMiss(ip);                    // a cookie is a guess too
  const room = await roomFor(want, req);
  if (!room) {
    const gone = want && !known(want) ? { 'Set-Cookie': setCookie(req, '') } : null;       // forget a session that no longer exists
    if (PAGES.has(p.replace(/^\/|\/$/g, '')) || p === '/sounds') { if (gone) res.setHeader('Set-Cookie', gone['Set-Cookie']); return landing(req, res); }
    res.writeHead(404, Object.assign({}, HEAD, gone || {})); res.end('Not found'); return;
  }
  const up = http.request({ host: '127.0.0.1', port: room.port, method: req.method, path: inner, headers: Object.assign({}, req.headers, { connection: 'close' }) }, (r) => {
    const h = Object.assign({}, r.headers);
    if (/text\/html/.test(String(h['content-type'] || ''))) {       // the game's pages may only talk to this address, and cannot be framed
      const host = String(req.headers.host || '').replace(/[^\w.\-:\[\]]/g, '');
      h['content-security-policy'] = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; " +
        "connect-src 'self' ws://" + host + " wss://" + host + "; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
      h['x-frame-options'] = 'DENY';
    }
    if (BASE && /text\/html/.test(String(h['content-type'] || ''))) {     // under a folder: point the page's own links back into it
      const parts = []; r.on('data', (d) => parts.push(d)); r.on('end', () => {
        const html = Buffer.concat(parts).toString('utf8').replace(/\b(src|href|action)="\/(?!\/)/g, '$1="' + BASE + '/').replace(/<head>/i, '<head><script>window.LE_BASE=' + JSON.stringify(BASE) + '</script>');
        delete h['content-length']; delete h['transfer-encoding']; h['content-length'] = Buffer.byteLength(html);
        res.writeHead(r.statusCode, h); res.end(req.method === 'HEAD' ? undefined : html);
      });
      return;
    }
    res.writeHead(r.statusCode, h); r.pipe(res);
  });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502, HEAD); res.end(); });
  up.end();
}
const server = http.createServer((req, res) => { handle(req, res).catch((e) => { console.error('request error', e && e.message); try { if (!res.headersSent) res.writeHead(500); res.end(); } catch (x) { /* closed */ } }); });
server.headersTimeout = 15000; server.requestTimeout = 30000; server.maxConnections = 1500;
const socksByIp = new Map();
server.on('upgrade', (req, sock, head) => {
  const deny = () => { try { sock.destroy(); } catch (e) { /* ignore */ } };
  sock.on('error', () => {});
  let pathOnly = ''; try { pathOnly = new URL(req.url, 'http://x').pathname; } catch (e) { return deny(); }
  if (pathOnly !== BASE + '/ws' || !sameSite(req)) return deny();           // only the game's own pages may open its socket
  const ip = ipOf(req), code = cookieRoom(req);
  if (!code || guessLocked(ip)) return deny();
  if (!known(code)) { guessMiss(ip); return deny(); }
  roomFor(code, req).then((room) => {
    if (!room || sock.destroyed || room.socks.size >= MAX_SOCKS || (socksByIp.get(ip) || 0) >= MAX_SOCKS_IP) return deny();
    const up = net.connect(room.port, '127.0.0.1');
    const done = () => { if (!room.socks.delete(sock)) return; socksByIp.set(ip, Math.max(0, (socksByIp.get(ip) || 1) - 1)); if (!socksByIp.get(ip)) socksByIp.delete(ip); room.idleAt = Date.now(); try { up.destroy(); } catch (e) { /* ignore */ } try { sock.destroy(); } catch (e) { /* ignore */ } };
    room.socks.add(sock); room.used = true; socksByIp.set(ip, (socksByIp.get(ip) || 0) + 1);
    up.on('connect', () => {
      let h = req.method + ' ' + req.url.slice(BASE.length) + ' HTTP/1.1\r\n';
      for (let i = 0; i < req.rawHeaders.length; i += 2) h += req.rawHeaders[i] + ': ' + req.rawHeaders[i + 1] + '\r\n';
      up.write(h + '\r\n'); if (head && head.length) up.write(head);
      up.pipe(sock); sock.pipe(up);
    });
    up.on('error', done); up.on('close', done); sock.on('close', done); sock.on('error', done);
  }, deny);
});
process.on('uncaughtException', (e) => console.error('gateway error (kept running):', e && e.stack || e));
process.on('unhandledRejection', (e) => console.error('gateway rejection (kept running):', e && e.message || e));
let stopping = false;
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => {
  if (stopping) return; stopping = true;
  for (const r of rooms.values()) try { r.child.kill('SIGTERM'); } catch (e) { /* gone */ }      // every session saves its run first
  server.close(); setTimeout(() => process.exit(0), rooms.size ? 2500 : 50);
});
server.listen(PORT, '0.0.0.0', () => console.log(`Last Ember gateway on :${PORT} · up to ${MAX_ROOMS} sessions of ${MAX_PLAYERS} · data in ${DATA}${CREATE_KEY ? ' · host password set' : ''}${TRUST_PROXY ? ' · behind a proxy' : ''}`));
