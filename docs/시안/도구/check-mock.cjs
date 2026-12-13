// 시안을 390 과 1440 폭에서 열어 보고 화면을 찍는다.
// 쓰는 법: node docs/시안/도구/check-mock.cjs 홈 [axe.min.js 의 자리]   (홈 자리에 목록 같은 시안 이름)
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

// 목록 시안만: 걸러 보기가 실제로 걸러지는지 눌러 본다.
// 기대하는 벌 수는 화면의 카드에 적힌 값(data-*)으로 따로 세어 견준다.
async function listTests(page, width, view, say, shots) {
  const sec = view === 'full' ? '#list-dol' : '#list-dress';
  const total = view === 'full' ? 8 : 11;
  if (await page.evaluate(() => document.querySelector('.menu-btn').getAttribute('aria-expanded') === 'true')) await page.click('.menu-btn');
  const shown = () => page.evaluate(s => [...document.querySelectorAll(s + ' .list-cards > li')].filter(li => !li.hidden).length, sec);
  const expect = cond => page.evaluate(([s, c]) => [...document.querySelectorAll(s + ' .list-cards > li')].filter(li => Object.entries(c).every(([k, v]) => (li.dataset[k] || '').split(' ').includes(v))).length, [sec, cond]);
  const countText = () => page.textContent(sec + ' .count');
  const press = async (g, v) => {
    const moreBtn = page.locator(sec + ' .fmore-btn');
    const b = page.locator(`${sec} .fgroup[data-group="${g}"] .fbtn[data-v="${v}"]`);
    if (!(await b.isVisible())) await moreBtn.click();
    await b.click();
  };
  say((await shown()) === total && (await countText()) === `옷 ${total}벌`, `처음에는 ${total}벌이 모두 보임 (${await countText()})`);
  say((await page.locator(sec + ' .clear').isHidden()), "고른 조건이 없을 때 '조건 모두 지우기'가 숨음");
  if (width < 800) say(await page.locator(sec + ' .fmore').isHidden(), "휴대폰에서는 첫 묶음만 보이고 나머지는 '조건 더 보기' 안에 있음");
  else say(await page.locator(sec + ' .fmore-btn').isHidden() && await page.locator(sec + ' .fmore .fbtn').first().isVisible(), '넓은 화면에서는 묶음이 모두 펼쳐져 있음');

  const steps = view === 'full'
    ? [[['who', 'girl']], [['use', 'rent']], [['size', 'a']]]
    : [[['kind', 'set']], [['tone', 'pink']]];
  const cond = {};
  for (const st of steps) {
    for (const [g, v] of st) { await press(g, v); cond[g] = v; }
    const want = await expect(cond), got = await shown();
    say(got === want && want > 0 && (await countText()) === `옷 ${want}벌`, `${JSON.stringify(cond)} → ${got}벌 (따로 센 값 ${want})`);
  }
  const chips = await page.locator(sec + ' .chip').count();
  say(chips === Object.keys(cond).length, `고른 조건 딱지 ${chips}개`);
  say((await page.evaluate(() => location.search)).includes(Object.entries(cond)[0].join('=')), `주소의 물음표 뒤에 조건이 적힘 (${await page.evaluate(() => location.search)})`);
  const snap = async file => {
    await page.setViewportSize({ width, height: width < 800 ? 1500 : 1100 });
    await page.evaluate(() => window.scrollTo(0, document.querySelector('.head').offsetTop));
    await page.screenshot({ path: path.join(shots, file), type: 'jpeg', quality: 80 });
    await page.setViewportSize({ width, height: width < 800 ? 844 : 900 });
  };
  if (width === 390) await snap(`목록_390_${view === 'full' ? '돌복' : '드레스'}_걸러본모습.jpg`);

  // 딱지 하나 지우기
  await page.locator(sec + ' .chip').first().click();
  delete cond[Object.keys(cond)[0]];
  say((await shown()) === (await expect(cond)), `딱지를 하나 지우면 그 조건만 풀림 (${await shown()}벌)`);

  // 맞는 옷이 없는 조합
  await page.locator(sec + ' .clear').click();
  say((await shown()) === total, "'조건 모두 지우기'를 누르면 다시 모두 보임");
  const none = view === 'full' ? [['who', 'boy'], ['tone', 'pink']] : [['kind', 'set'], ['tone', 'white']];
  for (const [g, v] of none) await press(g, v);
  say((await shown()) === 0 && await page.locator(sec + ' .empty').isVisible(), "맞는 옷이 없으면 '조건에 맞는 옷이 없어요'가 보임");
  const small = await page.evaluate(() => [...document.querySelectorAll('a,button')].filter(el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.classList.contains('skip') && (b.height < 44 || b.width < 44); }).map(el => el.textContent.trim().slice(0, 20)));
  say(small.length === 0, `걸러 본 뒤에도 44px 보다 작은 단추 없음 ${small.join(' | ')}`);
  const sc = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  say(sc <= 0, `걸러 본 뒤에도 가로 스크롤 없음 (${sc})`);
  if (view === 'full') await snap(`목록_${width}_맞는옷없음.jpg`);
  await page.locator(sec + ' .clear-all').click();
  say((await shown()) === total, "빈 화면의 '조건 모두 지우기'도 됨");

  // 주소로 바로 들어왔을 때
  const q = view === 'full' ? '?who=boy&use=buy' : '?kind=onepiece&tone=white';
  const p2 = await page.context().browser().newPage({ viewport: { width, height: 844 } });
  await p2.goto(page.url().split('?')[0] + q);
  await p2.evaluate(v => { document.body.dataset.view = v; }, view);
  if (view === 'full') {
    const n = await p2.evaluate(s => [...document.querySelectorAll(s + ' .list-cards > li')].filter(li => !li.hidden).length, sec);
    const w = await p2.evaluate(s => [...document.querySelectorAll(s + ' .list-cards > li')].filter(li => li.dataset.who === 'boy' && li.dataset.use.split(' ').includes('buy')).length, sec);
    say(n === w && w > 0, `조건이 적힌 주소(${q})로 열면 걸러진 채로 열림 (${n}벌)`);
  }
  await p2.close();
}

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
          out.over = [...document.querySelectorAll('h1,h2,h3,p,a,span,li,button')].filter(vis).filter(el => !el.classList.contains('vh')).filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline').map(el => el.textContent.trim().slice(0, 20));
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
        if (name === '홈' && view === 'full' && font !== 'a') await page.screenshot({ path: path.join(shots, `${name}_${width}_글꼴${font.toUpperCase()}_위쪽.jpg`), clip: { x: 0, y: 0, width, height: width < 800 ? 1500 : 1000 }, type: 'jpeg', quality: 80 });
        if (width === 390 && view === 'full' && font === 'a') {
          await page.click('.menu-btn');
          const open = await page.evaluate(() => !document.getElementById('panel').hidden && document.querySelector('.menu-btn').getAttribute('aria-expanded') === 'true');
          say(open, '메뉴 단추를 누르면 펼쳐짐');
          if (name === '홈') await page.screenshot({ path: path.join(shots, `${name}_390_메뉴펼침.jpg`), clip: { x: 0, y: 0, width: 390, height: 1100 }, type: 'jpeg', quality: 80 });
        }
        if (name === '목록' && font === 'a') await listTests(page, width, view, say, shots);
        await page.close();
      }
    }
  }
  await browser.close();
  console.log(bad ? `\n안 된 것 ${bad}개` : '\n모두 됨');
  process.exit(bad ? 1 : 0);
})();
