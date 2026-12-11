const path = require('path');
const f = path.resolve(process.argv[2]);
const t0 = Date.now();
const m = require(f);
console.error('[runner] loaded module in ' + (Date.now() - t0) + 'ms');
process.on('exit', () => console.error('[runner] exit after ' + (Date.now() - t0) + 'ms'));
try { m.main([]); } catch (e) { console.error('[runner] threw', e && (e.stack || e)); }
