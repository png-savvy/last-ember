// Fortress mode: one front, a strip of ground, Campfires that pay. Run: node test/fortress.js
const GD = require('../public/js/data.js');
const { Sim } = require('../public/js/sim.js');
function assert(c, msg) { if (!c) throw new Error('ASSERT: ' + msg); }
const F = GD.FORT, C = GD.CELL;
function game(fort) {
  const s = new Sim(); s.fortress = fort; s.addPlayer('p0xxxx', 'P'); s.startGame(); s.syncLive();
  return s;
}
function put(s, id, cx, cy) { const p = s.players[0]; s.selectBuild(p.id, id); p.buildAt = { x: cx * C + 20, y: cy * C + 20 }; const ok = s.place(p.id); return ok; }
// 1. the Campfire is a Fortress build only, costs more each time, and stops at the limit
{
  const n = game(false); n.players[0].money = 1e6;
  assert(!GD.unlocked('camp', 9, true) && !put(n, 'camp', 30, 13) && !n.structs.length, 'no Campfires outside Fortress mode');
  const s = game(true); const p = s.players[0]; p.money = 1e6;
  assert(GD.unlocked('camp', 1, false), 'Campfire is in the Fortress shop from night 1');
  assert(!put(s, 'camp', 10, 13) && !put(s, 'camp', 30, 3), 'nothing is built off the strip');
  const costs = [];
  for (let i = 0; i < F.max + 1; i++) { const m = p.money; put(s, 'camp', 28 + i, 11); costs.push(Math.round(m - p.money)); }
  assert(costs[0] === 80 && costs[1] > costs[0] && costs[F.max - 1] > costs[F.max - 2] && costs[F.max] === 0, 'rising price, then the limit: ' + costs);
  console.log('campfire prices: ' + costs.slice(0, F.max).join(', '));
}
// 2. the horde comes from the east and never leaves the strip
{
  const s = game(true); const p = s.players[0];
  s.startNight(); let seen = 0;
  for (let t = 0; t < 60 * 40 && s.phase === 'night'; t++) {
    p.hp = p.maxhp; s.setInput(p.id, { mx: 0, my: 0, aim: 0, fire: false }); s.update(1 / 60); s.events.length = 0;
    for (const z of s.zombies) {
      seen++;
      assert(z.y >= F.y0 * C - 1 && z.y <= (F.y1 + 1) * C + 1, 'zombie off the strip at y ' + Math.round(z.y));
      assert(z.x >= F.x0 * C - 1, 'zombie west of the strip');
    }
    assert(p.x >= F.x0 * C && p.y >= F.y0 * C && p.y <= (F.y1 + 1) * C, 'survivor stays on the strip');
  }
  assert(seen > 100 && s.forecast.sides.join() === 'E', 'east only');
}
// 3. money: kills pay less, Campfires make it up and then some
function income(fort, camps) {
  const s = game(fort); const p = s.players[0]; p.money = 1e6;
  for (let i = 0; i < camps; i++) put(s, 'camp', 28 + i, 11);
  s.night = 5; s.phase = 'night'; s.queue = []; s.cash = [];
  const m0 = p.money; let drops = 0;
  for (let i = 0; i < 4000; i++) { const z = s.spawnZombie('walker', 1500, 520); s.killZombie(z); s.zombies.length = 0; if (s.cash.length > 50) { for (const c of s.cash) drops += c.v; s.cash.length = 0; } }   // many kills: cash drops are chance
  for (const c of s.cash) drops += c.v;
  for (const st of s.structs) if (st.id === 'camp') s.payCamp(st);
  return p.money - m0 + drops;
}
{
  const base = income(false, 0), rows = [];
  for (const k of [0, 2, 4, 6]) rows.push(k + ' fires ' + Math.round(income(true, k) / base * 100) + '%');
  console.log('fortress income vs open field: ' + rows.join(', '));
  const r0 = income(true, 0) / base, r6 = income(true, 6) / base;
  assert(Math.abs(r0 - F.kill) < 0.06 && Math.abs(r6 - (F.kill + 6 * F.camp)) < 0.08, 'income shares');
}
// 4. it survives a save
{ const s = game(true); const t = new Sim(); t.load(JSON.parse(JSON.stringify(s.serialize()))); assert(t.fortress === true, 'mode is saved'); }
GD.live.fort = false; GD.live.camps = 0;
console.log('fortress OK');
