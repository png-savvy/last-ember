// Every gun, at every upgrade milestone, fired into a crowd: nothing throws, and each milestone does what it says.
// Run: node test/guns.js
const GD = require('../public/js/data.js');
const { Sim } = require('../public/js/sim.js');
function assert(c, msg) { if (!c) throw new Error('ASSERT: ' + msg); }
function trial(id, lvl, seconds) {
  const s = new Sim(); s.dev.unlockAll = true; s.addPlayer('p0xxxx', 'P'); s.startGame();
  const p = s.players[0]; p.x = 400; p.y = 540; p.money = 1e7;
  if (id !== 'pistol') s.buyWeapon(p.id, id);
  s.selectWeapon(p.id, id); p.weapons[id].lvl = lvl; p.weapons[id].reserve = 1e6; p.cd = 0;
  s.night = 14; s.phase = 'night'; s.queue = ['walker']; s.spawnT = 1e9; s.zombies = [];
  for (let i = 0; i < 14; i++) { const z = s.spawnZombie(i % 5 === 4 ? 'ironhide' : 'walker', 470 + i * 15, 540 + ((i % 3) - 1) * 16); z.speed = 0; z.hp = z.maxhp = 1e7; }
  const seen = {}; let dealt = 0; const hp0 = s.zombies.reduce((a, z) => a + z.hp, 0);
  for (let t = 0; t < seconds * 60; t++) {
    s.setInput(p.id, { mx: 0, my: 0, aim: 0, fire: true, assist: false }); p.hp = p.maxhp;
    s.update(1 / 60);
    for (const e of s.events) seen[e.type] = (seen[e.type] || 0) + 1;
    s.events.length = 0;
    for (const z of s.zombies) assert(isFinite(z.hp) && isFinite(z.x), 'finite ' + id);
    if (s.phase !== 'night') break;
  }
  dealt = hp0 - s.zombies.reduce((a, z) => a + Math.max(0, z.hp), 0);
  return { seen, dps: dealt / seconds, w: GD.gunAt(id, lvl) };
}
const rows = [];
for (const id of GD.WEAPON_ORDER) {
  assert(GD.GUN_PERKS[id] && GD.GUN_PERKS[id].length === 3 && GD.UPG.first[id] > 0, 'milestones and a price for ' + id);
  const r = [0, 5, 10, 15].map((L) => trial(id, L, 6));
  rows.push(GD.WEAPONS[id].name.padEnd(15) + r.map((x, i) => ('Mk' + ([0, 5, 10, 15][i] + 1)).padStart(5) + ' ' + String(Math.round(x.dps)).padStart(6)).join(' '));
  assert(r[3].dps > r[0].dps * 8, id + ' is far stronger at Mk 16 than Mk 1: ' + Math.round(r[0].dps) + ' -> ' + Math.round(r[3].dps));
}
console.log('damage per second into a standing crowd of 14 (night 14):\n' + rows.join('\n'));
// spot checks: the milestone flags reach the game
assert(trial('pistol', 5, 45).seen.crit > 0, 'Sidearm Mk 6 crits');
assert(trial('launcher', 10, 4).seen.explosion > trial('launcher', 5, 4).seen.explosion * 2, 'Thumper Mk 11 throws bomblets');
assert(trial('rifle', 15, 4).seen.explosion > 0, 'Rifle Mk 16 explosive rounds');
assert(GD.gunAt('smg', 5).mag === 51 && GD.gunAt('smg', 4).mag === 34 && GD.gunAt('smg', 0) === GD.WEAPONS.smg, 'milestones only from their level');
assert(GD.gunAt('minigun', 5).slowFire === 1 && GD.gunAt('arc', 5).chain === 9 && GD.gunAt('saw', 15).pellets === 2, 'stats change');
console.log('guns OK');
