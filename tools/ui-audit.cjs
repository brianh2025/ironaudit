/* ironaudit 介面巡檢（依 docs/ui-spec.md）
   用法：node tools/ui-audit.cjs [輸出資料夾] [寬度,...]
   例：  node tools/ui-audit.cjs /tmp/audit 390,360,1280
   以 tools/mobile-fixture.json 載入最壞情況資料，走過所有分頁與主要視窗，量測規範中可自動檢查的條目，
   輸出 report.json（逐條問題）與每個畫面的截圖。需要 Playwright（雲端環境已預裝）。 */
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), OUT = process.argv[2] || path.join(ROOT, 'audit-out');
const WIDTHS = (process.argv[3] || '390').split(',').map(Number);
fs.mkdirSync(OUT, {recursive: true});

/* 在頁面內執行的量測：回傳 [{rule, msg, text}] */
function measure() {
  const out = [], W = innerWidth, add = (rule, el, msg) => out.push({rule, msg, text: (el.innerText || el.value || el.getAttribute('aria-label') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40)});
  const vis = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const scrollAncestor = el => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; } return false; };
  // 第 1 條：整頁橫向捲動、元素超出螢幕
  if (document.documentElement.scrollWidth > W + 1) out.push({rule: 1, msg: `整頁寬 ${document.documentElement.scrollWidth}px > 螢幕 ${W}px`, text: ''});
  for (const el of document.querySelectorAll('body *')) { if (!vis(el) || el.closest('.psheets')) continue; const r = el.getBoundingClientRect();
    if (r.right > W + 1 && !scrollAncestor(el)) add(1, el, `超出螢幕右緣 ${Math.round(r.right - W)}px`); }
  // 第 2、3 條：拆字（窄而高的文字區塊）
  for (const el of document.querySelectorAll('td,th,span,b,label,a,button,div,h2,h3')) {
    if (!vis(el) || el.closest('.psheets') || el.children.length > 1) continue; const t = (el.innerText || '').trim(); if (t.length < 3) continue;
    const s = getComputedStyle(el), fs_ = parseFloat(s.fontSize), lh = parseFloat(s.lineHeight) || fs_ * 1.4, r = el.getBoundingClientRect();
    const cw = r.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), ch = r.height - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
    if (cw < fs_ * 2.5 && ch > lh * 2.5) add(3, el, `拆字：寬 ${Math.round(cw)}px、約 ${Math.round(ch / lh)} 行`);
  }
  // 第 7、10 條：觸控目標、按鈕折行
  for (const el of document.querySelectorAll('button, a[href], select, input:not([type=hidden]), label.b')) {
    if (!vis(el) || el.closest('.psheets') || el.closest('td.pre')) continue; const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    const inText = el.tagName === 'A' && el.closest('p, .mute'); if (inText) continue;
    const isPri = el.classList.contains('p'), small = Math.min(r.width, r.height);
    if (small < 24 && !(el.type === 'checkbox' || el.type === 'radio')) add(7, el, `觸控目標 ${Math.round(r.width)}×${Math.round(r.height)} < 24px（WCAG 底線）`);
    else if (isPri && r.height < 48 && W <= 760) add(7, el, `主要按鈕高 ${Math.round(r.height)}px < 48px`);
    else if (el.tagName === 'BUTTON' && r.height < 32 && W <= 760) add(7, el, `按鈕高 ${Math.round(r.height)}px < 32px`);
    if (el.tagName === 'BUTTON') { const lh = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.4, ih = r.height - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
      if (ih > lh * 1.6) add(10, el, `按鈕文字折成 ${Math.round(ih / lh)} 行`); }
  }
  // 第 8 條：每張卡片只有一個主要按鈕
  for (const c of document.querySelectorAll('.card')) { if (!vis(c)) continue; const n = [...c.querySelectorAll(':scope button.p, :scope label.b.p')].filter(b => vis(b) && b.closest('.card') === c).length;
    if (n > 1) add(8, c.querySelector('h2') || c, `同一卡片有 ${n} 個主要按鈕`); }
  // 第 11 條：輸入框字級（手機）
  if (W <= 760) for (const el of document.querySelectorAll('input, select, textarea')) { if (!vis(el)) continue; const f = parseFloat(getComputedStyle(el).fontSize); if (f < 16) add(11, el, `輸入框字級 ${f}px < 16px`); }
  // 第 12 條：彈出視窗寬度
  for (const m of document.querySelectorAll('.modal > .card')) { const r = m.getBoundingClientRect(); if (r.left < 0 || r.right > W + 1) add(12, m.querySelector('h2') || m, '彈出視窗超出螢幕'); }
  // 第 13 條：文字對比（WCAG 2.x 對比公式）
  const rgb = c => (c.match(/[\d.]+/g) || []).map(Number), lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const bgOf = el => { for (let p = el; p; p = p.parentElement) { const c = rgb(getComputedStyle(p).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > .5)) return c; } return [255, 255, 255]; };
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || el.closest('.psheets') || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const s = getComputedStyle(el), a = lum(rgb(s.color)), b = lum(bgOf(el)), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700), need = big ? 3 : 4.5;
    if (ratio < need && !el.disabled && !el.closest('[disabled]')) add(13, el, `對比 ${ratio.toFixed(2)}:1 < ${need}:1`);
  }
  return out;
}

(async () => {
  const b = await chromium.launch(), report = {};
  for (const W of WIDTHS) {
    const ctx = await b.newContext({viewport: {width: W, height: W <= 760 ? 844 : 900}, ignoreHTTPSErrors: true});
    const pg = await ctx.newPage(); pg.on('dialog', d => d.dismiss());
    await pg.goto('file://' + path.join(ROOT, 'index.html')); await pg.waitForSelector('text=＋ 新增專案', {timeout: 30000});
    await pg.setInputFiles('input[type=file][accept=".json"]', path.join(__dirname, 'mobile-fixture.json')); await pg.waitForSelector('nav button');
    const shot = async name => { const key = `${W}-${name}`, f = path.join(OUT, key.replace(/[\/／]/g, '_') + '.png');
      await pg.screenshot({path: f}); report[key] = await pg.evaluate(measure); };
    const closeModals = async () => { while (await pg.locator('.modal').count()) { await pg.locator('.modal').last().locator('button:has-text("關閉")').first().click(); await pg.waitForTimeout(150); } };
    for (const n of await pg.$$eval('nav button', bs => bs.map(x => x.textContent))) {
      await pg.click(`nav button:has-text("${n}")`); await pg.waitForTimeout(300);
      const subs = await pg.$$eval('.subnav button', bs => bs.map(x => x.textContent));
      for (const s of subs.length ? subs : [null]) { if (s) { await pg.click(`.subnav button:has-text("${s}")`); await pg.waitForTimeout(300); } await shot(s ? `${n}-${s}` : n); }
    }
    // 主要視窗
    const modals = [
      ['視窗-雲端同步', async () => pg.click('header button:has-text("雲端同步")')],
      ['視窗-雲端導入', async () => pg.click('header button:has-text("雲端導入")')],
      ['視窗-新增查驗', async () => { await pg.click('nav button:has-text("查驗")'); await pg.click('.subnav button:has-text("查驗填報")'); await pg.click('main .card button:has-text("＋ 新增")'); }],
      ['視窗-編輯查驗', async () => { await pg.click('nav button:has-text("查驗")'); await pg.click('.subnav button:has-text("查驗填報")'); await pg.locator('main tbody tr').first().click(); }],
      ['視窗-刪除專案', async () => { await pg.click('nav button:has-text("設定")'); await pg.click('button:has-text("刪除此專案")'); }],
    ];
    for (const [name, open] of modals) { try { await open(); await pg.waitForSelector('.modal', {timeout: 3000}); await pg.waitForTimeout(300); await shot(name); } catch (e) { report[`${W}-${name}`] = [{rule: 0, msg: '無法開啟：' + e.message.split('\n')[0], text: ''}]; } await closeModals(); }
    await ctx.close();
  }
  await b.close();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  const byRule = {}; for (const [k, v] of Object.entries(report)) for (const i of v) (byRule[i.rule] = byRule[i.rule] || []).push(k);
  console.log(`畫面數 ${Object.keys(report).length}，問題總數 ${Object.values(report).flat().length}`);
  for (const [r, ks] of Object.entries(byRule).sort((a, b) => a[0] - b[0])) console.log(`第 ${r} 條：${ks.length} 項（${new Set(ks).size} 個畫面）`);
})();
