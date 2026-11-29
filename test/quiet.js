// Runs the whole suite and prints one line per test file; full output only for a file that fails.
// Run: npm run check
const { spawnSync } = require('child_process');
const path = require('path');
let bad = 0;
for (const f of ['bot.js', 'server-smoke.js', 'autosave.js', 'guns.js', 'fortress.js', 'gateway.js']) {
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status === 0) { console.log('ok   ' + f); continue; }
  bad++;
  const out = (r.stdout + r.stderr).trim().split('\n');
  console.log('FAIL ' + f + ' (exit ' + r.status + ')\n' + out.slice(-25).join('\n'));
}
process.exit(bad ? 1 : 0);
