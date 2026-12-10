// Checkpointing runner: streams browser console + Java #console text to <out>.live every 5 s, final summary in <out>.log.
// Usage: node run2.cjs '<query string>' <timeoutSec> <outPrefix>
const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const [qs, tmo, out] = [process.argv[2], +process.argv[3] || 120, process.argv[4] || 'out/run'];
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 900, height: 560 } });
  const t0 = Date.now(); const ts = () => ((Date.now() - t0) / 1000).toFixed(1);
  const ev = fs.createWriteStream(out + '.events'); 
  p.on('console', m => ev.write(`[${ts()}s] ${m.type()}: ${m.text()}\n`));
  p.on('pageerror', e => ev.write(`[${ts()}s] PAGEERROR ${e.message}\n`));
  p.on('crash', () => ev.write(`[${ts()}s] PAGE CRASHED\n`));
  await p.goto('http://127.0.0.1:8080/' + (process.argv[5] || 'run.html') + '?' + qs);
  let con = '', done = false, peak = 0;
  const end = Date.now() + tmo * 1000;
  while (Date.now() < end) {
    await p.waitForTimeout(5000);
    try {
      const r = await p.evaluate(() => ({ c: document.getElementById('console').innerText, d: !!window.__done,
        m: performance.memory ? performance.memory.usedJSHeapSize : 0 }));
      con = r.c; done = r.d; peak = Math.max(peak, r.m);
      fs.writeFileSync(out + '.live', `# t=${ts()}s done=${done} jsHeapMB=${Math.round(r.m/1048576)} peakMB=${Math.round(peak/1048576)}\n` + con);
    } catch (e) { ev.write(`[${ts()}s] evaluate failed: ${e.message}\n`); break; }
    if (done) break;
  }
  await p.screenshot({ path: out + '.png' }).catch(() => {});
  fs.writeFileSync(out + '.log', `elapsed=${ts()}s done=${done} peakJsHeapMB=${Math.round(peak/1048576)}\n---- console ----\n${con}\n`);
  ev.end(); await b.close();
})();
