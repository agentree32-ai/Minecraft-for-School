// Usage: node run.cjs '<query string>' <timeoutSec> <outPrefix>
const { chromium } = require('playwright');
(async () => {
  const [qs, tmo, out] = [process.argv[2], +process.argv[3] || 120, process.argv[4] || 'out'];
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--max-old-space-size=8192'] });
  const p = await b.newPage({ viewport: { width: 900, height: 560 } });
  const lines = []; const t0 = Date.now();
  const rec = (s) => { const l = `[${((Date.now()-t0)/1000).toFixed(1)}s] ${s}`; lines.push(l); };
  p.on('console', m => rec(`${m.type()}: ${m.text()}`)); p.on('pageerror', e => rec('PAGEERROR ' + e.message));
  await p.goto('http://127.0.0.1:8080/run.html?' + qs);
  const end = Date.now() + tmo * 1000;
  while (Date.now() < end) { if (await p.evaluate(() => window.__done).catch(() => false)) break; await p.waitForTimeout(1000); }
  const con = await p.evaluate(() => document.getElementById('console').innerText).catch(e => 'ERR ' + e);
  const mem = await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize/1048576) + 'MB JS heap' : 'n/a').catch(() => 'n/a');
  await p.screenshot({ path: out + '.png' }).catch(() => {});
  require('fs').writeFileSync(out + '.log', lines.join('\n') + '\n---- #console ----\n' + con + '\n---- mem ' + mem + ' elapsed ' + ((Date.now()-t0)/1000) + 's\n');
  console.log(lines.slice(-40).join('\n')); console.log('---- console tail ----\n' + con.slice(-3000)); console.log('mem', mem, 'elapsed', (Date.now()-t0)/1000);
  await b.close();
})();
