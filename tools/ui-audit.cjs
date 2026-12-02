/* ironaudit 介面巡檢（依 docs/ui-spec.md v2.1；輸出的 rule 為規範條目編號：WCAG 準則或 S 編號）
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
  // 1.4.10 重排：整頁橫向捲動、元素超出螢幕
  if (document.documentElement.scrollWidth > W + 1) out.push({rule: '1.4.10', msg: `整頁寬 ${document.documentElement.scrollWidth}px > 螢幕 ${W}px`, text: ''});
  for (const el of document.querySelectorAll('body *')) { if (!vis(el) || el.closest('.psheets')) continue; const r = el.getBoundingClientRect();
    if (r.right > W + 1 && !scrollAncestor(el)) add('1.4.10', el, `超出螢幕右緣 ${Math.round(r.right - W)}px`); }
  // S3 拆字（窄而高的文字區塊）
  for (const el of document.querySelectorAll('td,th,span,b,label,a,button,div,h2,h3')) {
    if (!vis(el) || el.closest('.psheets') || el.children.length > 1) continue; const t = (el.innerText || '').trim(); if (t.length < 3) continue;
    const s = getComputedStyle(el), fs_ = parseFloat(s.fontSize), lh = parseFloat(s.lineHeight) || fs_ * 1.4, r = el.getBoundingClientRect();
    const cw = r.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), ch = r.height - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
    if (cw < fs_ * 2.5 && ch > lh * 2.5) add('S3', el, `拆字：寬 ${Math.round(cw)}px、約 ${Math.round(ch / lh)} 行`);
  }
  // 1.4.10 輸入欄位超出所在卡片（卡片可橫向捲動時，上面的整頁檢查抓不到；表格可捲動，欄位不該）
  for (const el of document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea')) {
    if (!vis(el) || el.closest('.psheets, table')) continue; const c = el.closest('.card'); if (!c) continue;
    const d = el.getBoundingClientRect().right - c.getBoundingClientRect().right; if (d > 1) add('1.4.10', el, `輸入欄位超出卡片右緣 ${Math.round(d)}px`); }
  // S3 文字輸入框過窄（內容會被擠成直排）
  for (const el of document.querySelectorAll('textarea, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=date]):not([type=number])')) {
    if (!vis(el) || el.closest('.psheets')) continue; const fz = parseFloat(getComputedStyle(el).fontSize);
    if (el.getBoundingClientRect().width < fz * 4) add('S3', el, `輸入框寬 ${Math.round(el.getBoundingClientRect().width)}px，不足 4 字`); }
  // 2.5.8／S6 觸控目標、S9 按鈕折行
  for (const el of document.querySelectorAll('button, a[href], select, input:not([type=hidden]), label.b')) {
    if (!vis(el) || el.closest('.psheets') || el.closest('td.pre')) continue; const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    const inText = el.tagName === 'A' && el.closest('p, .mute'); if (inText) continue;
    const isPri = el.classList.contains('p'), small = Math.min(r.width, r.height);
    if (small < 24 && !(el.type === 'checkbox' || el.type === 'radio')) add('2.5.8', el, `觸控目標 ${Math.round(r.width)}×${Math.round(r.height)} < 24px（WCAG 底線）`);
    else if (isPri && r.height < 48 && W <= 760) add('S6', el, `主要按鈕高 ${Math.round(r.height)}px < 48px`);
    else if (el.tagName === 'BUTTON' && r.height < 32 && W <= 760) add('S6', el, `按鈕高 ${Math.round(r.height)}px < 32px`);
    if (el.tagName === 'BUTTON' && el.textContent.trim()) { const rg = document.createRange(); rg.selectNodeContents(el); // 以實際排版的文字行數判斷（不受最小高度影響）
      const fz = parseFloat(s.fontSize), tops = [...rg.getClientRects()].filter(q => q.width > 1).map(q => q.top + q.height / 2).sort((x, y) => x - y);
      const lines = tops.reduce((n, y, i) => n + (i && y - tops[i - 1] > fz * 0.8 ? 1 : 0), tops.length ? 1 : 0); // 以文字中線相距超過 0.8 字高算新的一行
      if (lines > 1) add('S9', el, `按鈕文字折成 ${lines} 行`); }
  }
  // S7 每張卡片只有一個主要按鈕
  for (const c of document.querySelectorAll('.card')) { if (!vis(c)) continue; const n = [...c.querySelectorAll(':scope button.p, :scope label.b.p')].filter(b => vis(b) && b.closest('.card') === c).length;
    if (n > 1) add('S7', c.querySelector('h2') || c, `同一卡片有 ${n} 個主要按鈕`); }
  // S10 輸入框字級（手機）
  if (W <= 760) for (const el of document.querySelectorAll('input, select, textarea')) { if (!vis(el)) continue; const f = parseFloat(getComputedStyle(el).fontSize); if (f < 16) add('S10', el, `輸入框字級 ${f}px < 16px`); }
  // S11 彈出視窗寬度
  for (const m of document.querySelectorAll('.modal > .card')) { const r = m.getBoundingClientRect(); if (r.left < 0 || r.right > W + 1) add('S11', m.querySelector('h2') || m, '彈出視窗超出螢幕'); }
  // 1.4.3 文字對比（WCAG 2.x 對比公式）
  const rgb = c => (c.match(/[\d.]+/g) || []).map(Number), lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const bgOf = el => { for (let p = el; p; p = p.parentElement) { const c = rgb(getComputedStyle(p).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > .5)) return c; } return [255, 255, 255]; };
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || el.closest('.psheets') || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    const s = getComputedStyle(el), a = lum(rgb(s.color)), b = lum(bgOf(el)), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && +s.fontWeight >= 700), need = big ? 3 : 4.5;
    if (ratio < need && !el.disabled && !el.closest('[disabled]')) add('1.4.3', el, `對比 ${ratio.toFixed(2)}:1 < ${need}:1`);
  }
  // 2.1.1／4.1.2 可點元素須能用鍵盤操作：以 cursor:pointer 的起點（父層不是 pointer）找出可點元素，
  // 不是原生可聚焦元素、沒有 tabindex、也不在其中、內部也沒有可聚焦元素者列出
  const FOC = 'a[href],button,input,select,textarea,summary,label,[tabindex]';
  for (const el of document.querySelectorAll('body *')) {
    if (!vis(el) || el.closest('.psheets') || getComputedStyle(el).cursor !== 'pointer') continue;
    if (el.parentElement && getComputedStyle(el.parentElement).cursor === 'pointer') continue;
    if (el.closest(FOC) || el.querySelector('input,select,textarea,button,[tabindex]')) continue; // 內部已有可聚焦的操作元素（如標題內的展開鈕）
    add('2.1.1', el, '可點但無法用鍵盤操作（缺 tabIndex／Enter 觸發）'); }
  // 4.1.2 自訂按鈕須有名稱
  for (const el of document.querySelectorAll('[role=button]')) { if (vis(el) && !(el.innerText || el.getAttribute('aria-label') || '').trim()) add('4.1.2', el, 'role=button 沒有可讀名稱'); }
  // 3.3.2 輸入框須有標籤（label 包覆、label[for]、aria-label；只有 placeholder 不算）
  for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea')) {
    if (!vis(el) || el.closest('label') || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || (el.id && document.querySelector(`label[for="${el.id}"]`))) continue;
    add('3.3.2', el, `輸入框沒有標籤${el.placeholder ? '（只有提示文字：' + el.placeholder + '）' : ''}`); }
  return out;
}
/* 頁面層級（每個寬度只檢一次）：1.4.4 不鎖縮放、2.4.1 區塊標記、2.4.2 標題、3.1.1 語言、4.1.3 狀態訊息區 */
function pageChecks() {
  const out = [], v = document.querySelector('meta[name=viewport]')?.content || '';
  if (/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(\.0)?\b/.test(v)) out.push({rule: '1.4.4', msg: 'viewport 鎖定縮放：' + v, text: ''});
  for (const t of ['header', 'nav', 'main']) if (!document.querySelector(t)) out.push({rule: '2.4.1', msg: `缺少 <${t}> 區塊`, text: ''});
  if (!document.title.trim()) out.push({rule: '2.4.2', msg: '頁面沒有標題', text: ''});
  if (!/^zh/i.test(document.documentElement.lang)) out.push({rule: '3.1.1', msg: '頁面語言未標示為中文：' + document.documentElement.lang, text: ''});
  if (!document.querySelector('[aria-live], [role=status], [role=alert]')) out.push({rule: '4.1.3', msg: '頁面沒有任何狀態訊息區（aria-live／role=status）', text: ''});
  return out;
}
/* 原始碼層級：2.5.2 按下即觸發（列出所有 down 事件，含拖曳，需人工判斷） */
function sourceChecks() {
  const src = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').split('\n'), out = [];
  src.forEach((l, i) => { const m = l.match(/on(MouseDown|TouchStart|PointerDown)=/g); if (m) out.push({rule: '2.5.2', msg: `第 ${i + 1} 行使用 ${m.join('、')}（確認是否按下即觸發功能）`, text: l.trim().slice(0, 60)}); });
  return out;
}

(async () => {
  const b = await chromium.launch(), report = {};
  for (const W of WIDTHS) {
    const ctx = await b.newContext({viewport: {width: W, height: W <= 760 ? 844 : 900}, ignoreHTTPSErrors: true});
    const pg = await ctx.newPage(); pg.on('dialog', d => d.dismiss());
    await pg.goto('file://' + path.join(ROOT, 'index.html')); await pg.waitForSelector('text=＋ 新增專案', {timeout: 30000});
    await pg.setInputFiles('input[type=file][accept=".json"]', path.join(__dirname, 'mobile-fixture.json')); await pg.waitForSelector('nav button');
    report[`${W}-頁面層級`] = await pg.evaluate(pageChecks);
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
      ['視窗-成員管理', async () => { await pg.click('header button:has-text("雲端同步")'); await pg.click('button:has-text("封存與成員管理")'); await pg.click('.modal button:has-text("成員（")'); }], // 需以管理員登入（模擬後端）才開得到
      ['視窗-新增專案', async () => { await pg.click('header button:has-text("新增")'); // 帶入長檔名的待解析文件（最壞情況）
        await pg.setInputFiles('.modal input[type=file]', ['嵩-F-06-02-05-二崙鄉新庄子大排(新庄子段新庄子小段869地號旁)左岸復建工程-契約詳細價目表.xlsx', '預定進度表.pdf'].map(name => ({name, mimeType: 'application/octet-stream', buffer: Buffer.from('')}))); }],
      ['視窗-雲端導入', async () => pg.click('header button:has-text("雲端導入")')],
      ['視窗-新增查驗', async () => { await pg.click('nav button:has-text("查驗")'); await pg.click('.subnav button:has-text("查驗填報")'); await pg.click('main .card button:has-text("＋ 新增")'); }],
      ['視窗-編輯查驗', async () => { await pg.click('nav button:has-text("查驗")'); await pg.click('.subnav button:has-text("查驗填報")'); await pg.click('button[aria-label="全部展開"]'); await pg.locator('main tbody tr').first().click(); }], // 分組預設收合，先全部展開
      ['視窗-刪除專案', async () => { await pg.click('nav button:has-text("設定")'); await pg.click('button:has-text("刪除此專案")'); }],
      ['視窗-最近刪除', async () => { await pg.evaluate(() => Trash.put({id: 'audit-trash', info: {name: '嵩-F-06-02-05-二崙鄉新庄子大排(新庄子段新庄子小段869地號旁)左岸復建工程（已刪除）'}}));
        await pg.reload(); await pg.waitForSelector('nav button'); await pg.click('header button:has-text("最近刪除")'); }],
    ];
    for (const [name, open] of modals) { try { await open(); await pg.waitForSelector('.modal', {timeout: 3000}); await pg.waitForTimeout(300); await shot(name); } catch (e) { report[`${W}-${name}`] = [{rule: 0, msg: '無法開啟：' + e.message.split('\n')[0], text: ''}]; } await closeModals(); }
    await ctx.close();
  }
  await b.close();
  report['原始碼'] = sourceChecks();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  const byRule = {}; for (const [k, v] of Object.entries(report)) for (const i of v) (byRule[i.rule] = byRule[i.rule] || []).push(k);
  console.log(`畫面數 ${Object.keys(report).length}，問題總數 ${Object.values(report).flat().length}`);
  for (const [r, ks] of Object.entries(byRule).sort((a, b) => String(a[0]).localeCompare(String(b[0]), 'en', {numeric: true}))) console.log(`${r}：${ks.length} 項（${new Set(ks).size} 個畫面）`);
})();
