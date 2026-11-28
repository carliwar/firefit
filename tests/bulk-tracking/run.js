// Checks de navegador de la pestaña Seguimiento de /bulk. Cubren CA1-CA17 de specs/bulk-tracking/spec.md.
// Uso: cd tests && npm install && npx playwright install chromium && npm run test:bulk
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

const ROOT = path.resolve(__dirname, '../..');
let BASE;
const server = http.createServer((req, res) => {
  const p = path.resolve(ROOT, '.' + decodeURIComponent(req.url.split('?')[0].split('#')[0]));
  const file = fs.existsSync(p) && fs.statSync(p).isDirectory() ? path.join(p, 'index.html') : p;
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(fs.readFileSync(file));
});

const pad = n => (n < 10 ? '0' : '') + n;
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const TODAY = daysAgo(0);

// Un valor por grupo de 7 días, del más antiguo al más reciente, un pesaje diario.
function series(vals) {
  const out = {};
  vals.forEach((v, g) => {
    for (let i = 0; i < 7; i++) out[daysAgo((vals.length - 1 - g) * 7 + (6 - i))] = v;
  });
  return out;
}
const tracker = week => ({ blockIdx: 0, weekInBlock: 0, daysCompleted: [false, false, false, false, false], cycleComplete: false, totalWeeksCompleted: week - 1 });
const W = vals => ({ 'plan15w:weights': { weights: series(vals), waists: {} } });
const LOW = [77, 77.05, 77.1], HIGH = [76, 76.6, 77.2], OK = [76, 76.3, 76.6];

const results = [];
let browser;
async function t(name, seed, fn, opts = {}) {
  const ctx = await browser.newContext(opts.context || {});
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  // Siembra solo en la primera carga para que recargar conserve lo guardado por la página
  await page.addInitScript(s => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    Object.keys(s).forEach(k => localStorage.setItem(k, typeof s[k] === 'string' ? s[k] : JSON.stringify(s[k])));
  }, seed || {});
  if (opts.blockStorage) {
    await page.addInitScript(() => { Storage.prototype.setItem = function() { throw new Error('blocked'); }; });
  }
  try {
    await page.goto(BASE + '/bulk/' + (opts.hash === undefined ? '#seguimiento' : opts.hash));
    await page.waitForSelector('#track-status', { state: 'attached' });
    await fn(page);
    if (errors.length && !opts.allowErrors) throw new Error('errores de consola: ' + errors.join(' | '));
    results.push([name, 'PASS']);
  } catch (e) {
    results.push([name, 'FAIL', String(e.message).split('\n')[0]]);
  }
  await ctx.close();
}
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' esperado=' + JSON.stringify(b) + ' real=' + JSON.stringify(a)); };
const txt = (p, s) => p.locator(s).first().textContent().then(x => x.trim());
const visible = (p, s) => p.locator(s).first().isVisible();
const active = (p, id) => p.locator(id).evaluate(e => e.classList.contains('active'));
async function save(page, kind, date, value) {
  await page.fill('#track-' + kind + '-date', date);
  await page.fill('#track-' + kind + '-value', value);
  await page.click('#track-' + kind + '-form button[type=submit]');
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  BASE = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch();

  await t('CA1 sin datos', {}, async p => {
    eq(await txt(p, '#track-status'), 'Registra tu primer peso para empezar el seguimiento.');
    eq(await txt(p, '#track-last'), '—');
    eq(await txt(p, '#track-chart'), 'Aún no hay datos para graficar.');
  });

  await t('CA2 rechaza futuro y fuera de rango', {}, async p => {
    await save(p, 'weight', daysAgo(-1), '77');
    eq(await txt(p, '#track-weight-error'), 'La fecha no puede estar en el futuro.');
    await save(p, 'weight', TODAY, '20');
    eq(await txt(p, '#track-weight-error'), 'El valor debe estar entre 30 y 250.');
    await save(p, 'waist', TODAY, '300');
    eq(await txt(p, '#track-waist-error'), 'El valor debe estar entre 40 y 200.');
    eq(await p.locator('#track-rows-weight tr').count(), 0);
    eq(await p.evaluate(() => localStorage.getItem('plan15w:weights')), null, 'no persiste');
  });

  await t('CA3 decimales coma/punto y entradas inválidas', {}, async p => {
    await save(p, 'weight', TODAY, '77,5');
    eq(await txt(p, '#track-last'), '77.5');
    await save(p, 'weight', daysAgo(1), '77.5');
    eq(await p.locator('#track-rows-weight tr').count(), 2);
    for (const bad of ['7a', '1234', '', '77.555', '-70']) {
      await save(p, 'weight', daysAgo(2), bad);
      eq((await txt(p, '#track-weight-error')).startsWith('Escribe un número válido'), true, 'mensaje para "' + bad + '"');
    }
    eq(await p.locator('#track-rows-weight tr').count(), 2);
  });

  await t('CA4 misma fecha sobrescribe', {}, async p => {
    await save(p, 'weight', TODAY, '77');
    await save(p, 'weight', TODAY, '78.2');
    eq(await p.locator('#track-rows-weight tr').count(), 1);
    eq(await txt(p, '#track-last'), '78.2');
  });

  await t('CA5 promedio con 3 pesajes = —', { 'plan15w:weights': { weights: { [daysAgo(0)]: 77, [daysAgo(1)]: 77, [daysAgo(2)]: 77 }, waists: {} } },
    async p => eq(await txt(p, '#track-avg'), '—'));
  await t('CA5 promedio con 4 pesajes', { 'plan15w:weights': { weights: { [daysAgo(0)]: 77, [daysAgo(1)]: 77, [daysAgo(2)]: 77, [daysAgo(3)]: 78 }, waists: {} } },
    async p => eq(await txt(p, '#track-avg'), '77.25'));

  await t('CA6 semana<=2 -> adapt sin botón', { ...W(LOW), 'plan15w:tracker': tracker(2) }, async p => {
    eq(await p.locator('#track-status').getAttribute('data-tone'), 'adapt');
    eq(await visible(p, '#track-adjust-apply'), false);
  });

  await t('CA7 low 2 semanas -> botón +150', { ...W(LOW), 'plan15w:tracker': tracker(5) }, async p => {
    eq(await p.locator('#track-status').getAttribute('data-tone'), 'adjust');
    eq((await txt(p, '#track-adjust-apply')).startsWith('Aplicar ajuste: +150 kcal'), true);
  });
  await t('CA7 watch-low 1 semana -> sin botón', { ...W([76.5, 76.8, 76.85]), 'plan15w:tracker': tracker(5) }, async p => {
    eq(await p.locator('#track-status').getAttribute('data-tone'), 'watch');
    eq(await visible(p, '#track-adjust-apply'), false);
  });
  await t('CA8 high 2 semanas -> botón -150', { ...W(HIGH), 'plan15w:tracker': tracker(5) }, async p => {
    eq((await txt(p, '#track-adjust-apply')).startsWith('Aplicar ajuste: −150 kcal'), true);
  });
  await t('ritmo ok -> mantener', { ...W(OK), 'plan15w:tracker': tracker(5) }, async p => {
    eq(await p.locator('#track-status').getAttribute('data-tone'), 'ok');
    eq(await visible(p, '#track-adjust-apply'), false);
  });

  await t('CA9/CA10/CA12 aplicar, enfriamiento y deshacer', { ...W(LOW), 'plan15w:tracker': tracker(5) }, async p => {
    await p.click('#track-adjust-apply');
    eq(await visible(p, '#track-adjust-apply'), false, 'botón oculto tras aplicar');
    eq((await txt(p, '#track-status')).startsWith('Último ajuste: +150 kcal'), true, 'enfriamiento');
    eq(await visible(p, '#track-adjust-undo'), true);
    await p.click('#tab-btn-nutricion');
    eq(await txt(p, '#total-kcal'), '3325 kcal/día');
    eq(await txt(p, '#carb-grams'), '438');
    eq(await txt(p, '#macro-p-grams'), '200');
    eq(await txt(p, '#macro-f-grams'), '86');
    eq(await visible(p, '#adjust-note'), true);
    await p.click('#tab-btn-seguimiento');
    await p.click('#track-adjust-undo');
    eq(await visible(p, '#track-adjust-undo'), false);
    eq(await visible(p, '#track-adjust-apply'), true, 'vuelve a estar disponible');
    await p.click('#tab-btn-nutricion');
    eq(await txt(p, '#total-kcal'), '3175 kcal/día');
    eq(await txt(p, '#carb-grams'), '400');
  });

  await t('CA11 tope ±450', { ...W(LOW), 'plan15w:tracker': tracker(8),
    'plan15w:adjust': { kcal: 450, history: [{ date: daysAgo(60), delta: 150 }, { date: daysAgo(45), delta: 150 }, { date: daysAgo(30), delta: 150 }] } }, async p => {
    eq(await visible(p, '#track-adjust-apply'), false);
    eq((await txt(p, '#track-adjust-info')).includes('tope de ±450'), true);
  });

  await t('CA13 ajuste manipulado (delta 999)', { ...W(OK), 'plan15w:adjust': { kcal: 999, history: [{ date: daysAgo(40), delta: 999 }] } }, async p => {
    eq((await txt(p, '#track-adjust-info')).startsWith('Sin ajuste'), true);
  });
  await t('CA13 historial: trunca en la primera entrada inválida', { ...W(OK), 'plan15w:adjust': { kcal: 0, history: [
    { date: daysAgo(60), delta: 150 }, { date: daysAgo(50), delta: 999 }, { date: daysAgo(40), delta: 150 }] } }, async p => {
    const info = await txt(p, '#track-adjust-info');
    eq(info.includes('+150 kcal/día'), true);
    eq(info.includes('+300'), false);
  });
  await t('CA13 fechas desordenadas', { ...W(OK), 'plan15w:adjust': { kcal: 0, history: [
    { date: daysAgo(10), delta: 150 }, { date: daysAgo(30), delta: 150 }] } }, async p => {
    const info = await txt(p, '#track-adjust-info');
    eq(info.includes('+150 kcal/día'), true);
    eq(info.includes('+300'), false);
  });
  await t('CA14 JSON corrupto', { 'plan15w:weights': '{no es json', 'plan15w:adjust': 'x', 'plan15w:tracker': '[' }, async p => {
    eq(await txt(p, '#track-status'), 'Registra tu primer peso para empezar el seguimiento.');
  }, { allowErrors: true });
  await t('CA14 tipos erróneos, fechas inexistentes y valores fuera de rango', { 'plan15w:weights': { weights: { [TODAY]: '77', '2026-02-30': 77, [daysAgo(1)]: 9999, [daysAgo(2)]: 77 }, waists: [] } }, async p => {
    eq(await p.locator('#track-rows-weight tr').count(), 1);
  });
  await t('RNF2 HTML en claves guardadas no se ejecuta', { 'plan15w:weights': { weights: { '<img src=x onerror=window.__x=1>': 77 }, waists: {} } }, async p => {
    eq(await p.evaluate(() => window.__x === undefined), true);
  });

  await t('CA15 delta de cintura', { 'plan15w:weights': { weights: {}, waists: { [daysAgo(14)]: 84, [daysAgo(0)]: 85.2 } } }, async p => {
    eq(await txt(p, '#track-waist-latest'), '85.2');
    eq((await txt(p, '#track-waist-delta')).startsWith('+1.2 cm desde'), true);
  });
  await t('CA15 cintura sin referencia', { 'plan15w:weights': { weights: {}, waists: { [daysAgo(3)]: 84, [daysAgo(0)]: 85 } } }, async p => {
    eq((await txt(p, '#track-waist-delta')).startsWith('aún sin referencia'), true);
  });

  await t('CA17 eliminar registro', { 'plan15w:weights': { weights: { [daysAgo(0)]: 77, [daysAgo(1)]: 78 }, waists: {} } }, async p => {
    await p.locator('#track-rows-weight .track-del').first().click();
    eq(await p.locator('#track-rows-weight tr').count(), 1);
    eq(await txt(p, '#track-last'), '78');
  });

  await t('RNF4 almacenamiento bloqueado', {}, async p => {
    await save(p, 'weight', TODAY, '77');
    eq((await txt(p, '#track-weight-error')).startsWith('No se pudo guardar'), true);
  }, { blockStorage: true, allowErrors: true });

  await t('gráfico accesible con datos', { ...W(OK), 'plan15w:tracker': tracker(5) }, async p => {
    eq(await p.locator('#track-chart svg[role=img]').count(), 1);
  });

  await t('arranque directo en #seguimiento no rompe los formularios (regresión)', {}, async p => {
    await save(p, 'weight', TODAY, '77.5');
    eq(await txt(p, '#track-last'), '77.5');
  });

  await t('hash routing, flechas del teclado y pestaña persistida', {}, async p => {
    eq(await active(p, '#tab-seguimiento'), true);
    await p.goto(BASE + '/bulk/#nutricion');
    await p.reload();
    eq(await active(p, '#tab-nutricion'), true);
  });
  await t('teclado: flechas cambian de pestaña y se recuerda al recargar', {}, async p => {
    await p.goto(BASE + '/bulk/');
    await p.evaluate(() => localStorage.removeItem('activeTab'));
    await p.reload();
    eq(await active(p, '#tab-entrenamiento'), true);
    await p.focus('#tab-btn-entrenamiento');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('ArrowRight');
    eq(await active(p, '#tab-seguimiento'), true);
    await p.reload();
    eq(await active(p, '#tab-seguimiento'), true, 'persistida');
    await save(p, 'weight', TODAY, '77.5');
    eq(await txt(p, '#track-last'), '77.5');
  }, { hash: '' });

  await t('CA16 móvil 375 sin scroll horizontal', { ...W(LOW), 'plan15w:tracker': tracker(5) }, async p => {
    const m = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    eq(m.sw <= m.cw, true, 'scrollWidth ' + m.sw + ' > ' + m.cw);
  }, { context: { viewport: { width: 375, height: 800 } } });

  await t('regresión: Entrenamiento y Nutrición cargan', {}, async p => {
    await p.click('#tab-btn-entrenamiento');
    eq(await active(p, '#tab-entrenamiento'), true);
    await p.click('#tab-btn-nutricion');
    eq(await txt(p, '#total-kcal'), '3175 kcal/día');
    eq(await visible(p, '#adjust-note'), false);
  });

  await browser.close();
  server.close();
  let fail = 0;
  results.forEach(r => { if (r[1] !== 'PASS') fail++; console.log(r[1] + '  ' + r[0] + (r[2] ? '  -> ' + r[2] : '')); });
  console.log(`\n${results.length - fail}/${results.length} OK`);
  process.exit(fail ? 1 : 0);
})();
