// 시안을 390 과 1440 폭에서 열어 보고 화면을 찍는다.
// 쓰는 법: node docs/시안/도구/check-mock.cjs 홈 [axe.min.js 의 자리]
// 보는 것: 가로 스크롤, 깨진 사진, 44px 보다 작은 단추와 링크, 가운뎃점, 칸 밖으로 넘친 글자,
//          글꼴이 실제로 걸렸는지, (axe 가 있으면) 글자 대비와 접근성.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const name = process.argv[2] || '홈';
const axePath = process.argv[3];
const dir = path.resolve(__dirname, '..');
const url = 'file://' + path.join(dir, name + '.html');
const shots = path.join(dir, '화면');
fs.mkdirSync(shots, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  let bad = 0;
  const say = (ok, msg) => { if (!ok) bad++; console.log((ok ? '  됨  ' : '  안 됨 ') + msg); };

  for (const width of [390, 1440]) {
    for (const view of ['full', 'now']) {
      for (const font of ['a', 'b', 'c']) {
        const page = await browser.newPage({ viewport: { width, height: width < 800 ? 844 : 900 }, deviceScaleFactor: font === 'a' ? 2 : 1 });
        await page.goto(url);
        await page.evaluate(([v, f]) => { document.body.dataset.view = v; document.body.dataset.font = f; }, [view, font]);
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(async () => { for (const i of document.images) { i.loading = 'eager'; if (!i.complete) await new Promise(r => { i.onload = i.onerror = r; }); } });
        console.log(`\n[${name}] 폭 ${width}, 보기 ${view}, 글꼴 ${font}`);

        const r = await page.evaluate(() => {
          const vis = el => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
          const out = {};
          out.scroll = document.documentElement.scrollWidth - document.documentElement.clientWidth;
          out.broken = [...document.images].filter(i => vis(i) && (!i.complete || i.naturalWidth === 0)).map(i => i.getAttribute('src'));
          out.small = [...document.querySelectorAll('a,button')].filter(vis).filter(el => !el.classList.contains('skip')).map(el => { const b = el.getBoundingClientRect(); return { t: el.textContent.trim().slice(0, 20), w: Math.round(b.width), h: Math.round(b.height) }; }).filter(x => x.h < 44 || x.w < 44);
          out.dot = (document.body.innerText.match(/[·ㆍ・‧∙•]/g) || []).length;
          out.over = [...document.querySelectorAll('h1,h2,h3,p,a,span,li,button')].filter(vis).filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline').map(el => el.textContent.trim().slice(0, 20));
          out.out = [...document.querySelectorAll('body *')].filter(vis).filter(el => { const b = el.getBoundingClientRect(); return b.right > document.documentElement.clientWidth + 1 || b.left < -1; }).filter(el => !el.classList.contains('skip')).map(el => el.tagName + '.' + el.className).slice(0, 5);
          const fam = getComputedStyle(document.querySelector('h1')).fontFamily.split(',')[0].replace(/"/g, '');
          out.font = fam + ' ' + document.fonts.check('700 20px "' + fam + '"') + ' / 본문 ' + document.fonts.check('400 16px "본문"');
          out.fontsLoaded = [...document.fonts].filter(f => f.status === 'loaded').length;
          return out;
        });
        say(r.scroll <= 0, `가로 스크롤 없음 (${r.scroll})`);
        say(r.broken.length === 0, `깨진 사진 없음 ${r.broken.join(', ')}`);
        say(r.small.length === 0, `44px 보다 작은 단추와 링크 없음 ${JSON.stringify(r.small)}`);
        say(r.dot === 0, `가운뎃점 없음 (${r.dot})`);
        say(r.over.length === 0, `칸 밖으로 넘친 글자 없음 ${r.over.join(' | ')}`);
        say(r.out.length === 0, `화면 밖으로 나간 것 없음 ${r.out.join(' | ')}`);
        say(r.fontsLoaded >= 3, `글꼴 걸림: ${r.font}, 불러온 파일 ${r.fontsLoaded}개`);

        if (axePath && font === 'a') {
          await page.addScriptTag({ path: axePath });
          const v = await page.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.map(x => `${x.id}(${x.nodes.length}): ${x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' ; ')}`));
          say(v.length === 0, `axe 접근성 검사 ${v.length ? v.join('\n         ') : '걸린 것 없음'}`);
        }
        if (font === 'a') await page.screenshot({ path: path.join(shots, `${name}_${width}_${view === 'full' ? '다채운모습' : '지금있는것만'}.jpg`), fullPage: true, type: 'jpeg', quality: 78 });
        if (view === 'full' && font !== 'a') await page.screenshot({ path: path.join(shots, `${name}_${width}_글꼴${font.toUpperCase()}_위쪽.jpg`), clip: { x: 0, y: 0, width, height: width < 800 ? 1500 : 1000 }, type: 'jpeg', quality: 80 });
        if (width === 390 && view === 'full' && font === 'a') {
          await page.click('.menu-btn');
          const open = await page.evaluate(() => !document.getElementById('panel').hidden && document.querySelector('.menu-btn').getAttribute('aria-expanded') === 'true');
          say(open, '메뉴 단추를 누르면 펼쳐짐');
          await page.screenshot({ path: path.join(shots, `${name}_390_메뉴펼침.jpg`), clip: { x: 0, y: 0, width: 390, height: 1100 }, type: 'jpeg', quality: 80 });
        }
        await page.close();
      }
    }
  }
  await browser.close();
  console.log(bad ? `\n안 된 것 ${bad}개` : '\n모두 됨');
  process.exit(bad ? 1 : 0);
})();
