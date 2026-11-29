// The session gateway (gateway.js): codes, isolation between sessions, limits, and the attacks it must shrug off.
// Run: node test/gateway.js
const { spawn } = require('child_process'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const WebSocket = require('ws');
function assert(c, msg) { if (!c) throw new Error('ASSERT: ' + msg); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const B = process.env.TEST_BASE || '';          // TEST_BASE=/last-ember runs every check with the game in a folder
const PORT = 4577, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'le-gw-'));
const req = (p, o) => new Promise((res) => { o = o || {}; const r = http.request({ host: '127.0.0.1', port: PORT, path: p === '/healthz' ? p : B + p, method: o.method || 'GET', headers: Object.assign({ host: '127.0.0.1:' + PORT }, o.cookie ? { cookie: 'le_room=' + o.cookie } : {}, o.headers || {}) },
  (q) => { let b = ''; q.on('data', (d) => b += d); q.on('end', () => res({ s: q.statusCode, b, loc: q.headers.location && B && q.headers.location.startsWith(B) ? q.headers.location.slice(B.length) : q.headers.location, code: (/le_room=([A-Z2-9]{4,10})/.exec(String(q.headers['set-cookie'] || '')) || [])[1] })); }); r.on('error', (e) => res({ s: 0, b: String(e.code) })); if (o.body) r.write(o.body); r.end(); });
const ws = (id, o) => new Promise((res) => { o = o || {}; const w = new WebSocket('ws://127.0.0.1:' + PORT + B + '/ws?id=' + id, { headers: Object.assign({}, o.cookie ? { cookie: 'le_room=' + o.cookie } : {}, o.origin ? { origin: o.origin } : {}) });
  w.msgs = []; w.on('message', (d) => { try { w.msgs.push(JSON.parse(d)); } catch (e) { /* not json */ } }); w.on('open', () => res(w)); w.on('error', () => res(null)); w.on('unexpected-response', () => res(null)); });
const start = () => { const g = spawn(process.execPath, [path.join(__dirname, '..', 'gateway.js')], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: DATA, BASE_PATH: B, MAX_ROOMS: '2', MAX_PLAYERS: '2', PUBLIC_URL: '', TRUST_PROXY: '', CREATE_KEY: '' }), stdio: ['ignore', 'ignore', 'inherit'] }); return g; };
const up = async () => { for (let i = 0; i < 60; i++) { if ((await req('/healthz')).s === 200) return; await sleep(100); } throw new Error('gateway did not start'); };
(async () => {
  let gw = start(); await up();
  try {
    // no session yet: a landing page, and none of the game
    const home = await req('/');
    assert(home.s === 200 && /START A NEW SESSION/.test(home.b) && /JOIN A SESSION/.test(home.b), 'landing page');
    assert((await req('/js/sim.js')).s === 404 && (await req('/info')).s === 404, 'no game files without a session');
    assert((await ws('nocookie1')) === null, 'no socket without a session');
    assert((await req('/new')).s === 405, 'a session is only started by the form');
    assert((await req('/new', { method: 'POST', body: 'mode=screen', headers: { origin: 'https://evil.example' } })).s === 405, 'not from another site');
    assert((await req('/new', { method: 'POST', body: 'mode=screen', headers: { origin: 'null' } })).s === 405 && !/Referrer-Policy: no-referrer/i.test(home.b), 'nor from a hidden origin');
    // two sessions, each with its own code
    const a = await req('/new', { method: 'POST', body: 'mode=screen' }), b = await req('/new', { method: 'POST', body: 'mode=pad', headers: { origin: 'http://127.0.0.1:' + PORT } });   // as a browser sends it
    assert(a.s === 303 && a.loc === '/screen' && /^[A-HJ-NP-Z2-9]{5}$/.test(a.code), 'session A: ' + JSON.stringify(a));
    assert(b.s === 303 && b.loc === '/pad' && b.code && b.code !== a.code, 'session B has its own code');
    assert((await req('/new', { method: 'POST', body: 'mode=screen' })).s === 503, 'no third session when two is the limit');
    const page = await req('/screen', { cookie: a.code }), info = JSON.parse((await req('/info', { cookie: a.code })).b);
    assert(page.s === 200 && /<canvas/.test(page.b) && (await req('/js/sim.js', { cookie: a.code })).s === 200, 'the game is served inside a session');
    assert(info.joinUrl.endsWith(B + '/j/' + a.code + '/') && info.addresses.length === 0 && info.room === a.code, 'join link carries the code and leaks no addresses: ' + info.joinUrl);
    if (B) {                                  // in a folder: pages point back into it, and nothing answers outside it
      assert(page.b.includes('src="' + B + '/js/render.js') && page.b.includes('window.LE_BASE="' + B + '"') && !/(src|href)="\/(js|img|screen|sounds)/.test(page.b), 'page links are inside the folder');
      assert(/action="\/last-ember\/new"/.test(home.b) || home.b.includes('action="' + B + '/new"'), 'landing form posts inside the folder');
      const out = await new Promise((res) => http.get({ host: '127.0.0.1', port: PORT, path: '/screen', headers: { cookie: 'le_room=' + a.code } }, (q) => { q.resume(); res(q.statusCode); }));
      assert(out === 404, 'nothing is served outside the folder');
    }
    // joining by code, and guessing codes
    const j = await req('/j/' + a.code.toLowerCase() + '/'); assert(j.s === 303 && j.code === a.code && j.loc === '/', 'join by code (any case)');
    assert((await req('/j/' + a.code + '/screen')).loc === '/screen' && (await req('/join?code=' + a.code)).loc === '/j/' + a.code, 'join routes');
    assert((await req('/j/ZZZZ9')).s === 404, 'unknown code');
    // players in one session are invisible to the other
    const a1 = await ws('aplayer01', { cookie: a.code }), b1 = await ws('bplayer01', { cookie: b.code });
    assert(a1 && b1, 'sockets open inside sessions');
    a1.send(JSON.stringify({ t: 'hello', name: 'Alice' })); b1.send(JSON.stringify({ t: 'hello', name: 'Bob' })); await sleep(700);
    const seen = (w) => JSON.stringify(w.msgs);
    assert(/Alice/.test(seen(a1)) && !/Bob/.test(seen(a1)) && /Bob/.test(seen(b1)) && !/Alice/.test(seen(b1)), 'sessions do not see each other');
    assert((await ws('evilpage1', { cookie: a.code, origin: 'https://evil.example' })) === null, 'another website cannot open the socket');
    const own = await ws('ownpage01', { cookie: a.code, origin: 'http://127.0.0.1:' + PORT }); assert(own, 'the game\'s own page can'); own.close();
    // the session is full at two survivors
    const a2 = await ws('aplayer02', { cookie: a.code }), a3 = await ws('aplayer03', { cookie: a.code });
    a2.send(JSON.stringify({ t: 'hello', name: 'Carol' })); await sleep(200); a3.send(JSON.stringify({ t: 'hello', name: 'Dave' })); await sleep(500);
    assert(/session is full/.test(seen(a3)) && !/Dave/.test(seen(a1)), 'player limit');
    // the things that used to hurt a lone server
    assert((await req('/index.html%00.js', { cookie: a.code })).s === 400 && (await req('/info', { cookie: a.code })).s === 200, 'a NUL in the path no longer kills the session');
    for (const p of ['/../server.js', '/%2e%2e/package.json', '/..%2f..%2fgateway.js', '/j/../../etc/passwd']) assert([400, 403, 404].includes((await req(p, { cookie: a.code })).s), 'traversal ' + p);
    for (let i = 0; i < 1500; i++) a3.send('{"t":"act","a":"pause"}'); await sleep(400);
    assert(a3.readyState !== 1 && (await req('/info', { cookie: b.code })).s === 200, 'a flooding device is dropped, the other session is untouched');
    // guessing codes, by link or by hand-made cookie, locks the guesser out of every code (this one included)
    let locked = 0; for (let i = 0; i < 20; i++) { await req('/j/QQQQ' + 'ABCDEFGHJKLMNPQRSTUV'[i]); const r = await req('/info', { cookie: 'WWWW' + 'ABCDEFGHJKLMNPQRSTUV'[i] }); if (r.s === 429) locked++; }
    assert(locked > 0 && (await req('/j/' + b.code)).s === 429 && (await ws('guesser01', { cookie: b.code })) === null, 'a guesser is locked out, even from a right code');
    assert((await req('/j/' + b.code, { headers: { 'cf-connecting-ip': '9.9.9.9', 'x-forwarded-for': '9.9.9.9' } })).s === 429, 'and cannot dodge the lock with forged proxy headers');
    // start a run in A, stop the gateway, start it again: the code still works and the run is there
    a1.send(JSON.stringify({ t: 'act', a: 'start' })); await sleep(600);
    gw.kill('SIGTERM'); await new Promise((r) => gw.on('exit', r));
    assert(fs.readdirSync(path.join(DATA, 'rooms', a.code, 'saves')).some((f) => /^auto-/.test(f)), 'the run was saved when the session was stopped');
    gw = start(); await up();
    const back = await req('/j/' + a.code); assert(back.s === 303 && back.code === a.code, 'the code wakes the session up again');
    const a4 = await ws('aplayer01', { cookie: a.code }); a4.send(JSON.stringify({ t: 'hello', name: 'Alice' })); await sleep(700);
    assert(/Continue/.test(seen(a4)), 'its saved run is offered');
    console.log('gateway OK  (codes ' + a.code + ' / ' + b.code + ')');
  } finally { gw.kill('SIGTERM'); await sleep(300); fs.rmSync(DATA, { recursive: true, force: true }); }
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
