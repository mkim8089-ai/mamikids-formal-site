// 시안을 390 과 1440 폭에서 열어 보고 화면을 찍는다.
// 쓰는 법: node docs/시안/도구/check-mock.cjs 홈 [axe.min.js 의 자리]   (홈 자리에 목록, 상세, 대여안내, 매장 같은 시안 이름)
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

// 상세 시안만: 사진 넘기기, 호수 고르기, 붙어 따라오는 단추, 크게 보기, 주소 보내기를 눌러 본다.
async function detailTests(page, width, view, say, shots) {
  const pd = view === 'full' ? '.pd.only-full' : '.pd.only-now';
  const total = view === 'full' ? 5 : 3;
  if (await page.evaluate(() => document.querySelector('.menu-btn').getAttribute('aria-expanded') === 'true')) await page.click('.menu-btn');
  const cur = () => page.evaluate(s => { const l = [...document.querySelectorAll(s + ' .shot-list > li')]; return { n: l.length, shown: l.filter(x => !x.hidden).length, i: l.findIndex(x => !x.hidden), now: document.querySelector(s + ' .now').textContent, th: [...document.querySelectorAll(s + ' .thumbs button')].findIndex(b => b.getAttribute('aria-current') === 'true') }; }, pd);
  let c = await cur();
  say(c.n === total && c.shown === 1 && c.i === 0 && c.now === '1', `사진 ${c.n}장 가운데 첫 장만 보임`);
  await page.click(pd + ' .next'); c = await cur();
  say(c.i === 1 && c.now === '2' && c.th === 1, `'다음 사진'을 누르면 둘째 장, 숫자와 작은 사진도 따라감 (${c.now} / ${c.n})`);
  await page.click(pd + ' .prev'); await page.click(pd + ' .prev'); c = await cur();
  say(c.i === total - 1, `첫 장에서 '앞 사진'을 누르면 마지막 장 (${c.now})`);
  await page.locator(pd + ' .thumbs button').nth(2).click(); c = await cur();
  say(c.i === 2 && c.shown === 1, '작은 사진을 누르면 그 장이 보임');
  const loaded = await page.evaluate(async s => { const im = document.querySelector(s + ' .shot-list > li:not([hidden]) img'); if (!im.complete) await new Promise(r => { im.onload = im.onerror = r; }); return im.naturalWidth; }, pd);
  say(loaded === 1200, `넘긴 사진이 깨지지 않음 (폭 ${loaded})`);

  await page.click(pd + ' .zoom-btn');
  const z = await page.evaluate(async () => { const d = document.querySelector('.zoom'), im = d.querySelector('img'); if (!im.complete) await new Promise(r => { im.onload = im.onerror = r; }); return { open: d.open, w: im.getBoundingClientRect().width, src: im.getAttribute('src') }; });
  say(z.open && z.src.endsWith('-3.jpg'), `'크게 보기'를 누르면 보던 사진이 큰 창에 뜸 (${z.src})`);
  await page.click('.zoom-box img');
  const z2 = await page.evaluate(() => document.querySelector('.zoom img').getBoundingClientRect().width);
  say(z2 > z.w * 1.9, `큰 창의 사진을 누르면 두 배로 커짐 (${Math.round(z.w)} → ${Math.round(z2)})`);
  if (width === 390 && view === 'full') await page.screenshot({ path: path.join(shots, '상세_390_사진크게.jpg'), type: 'jpeg', quality: 80 });
  await page.click('.zoom-close');
  say(await page.evaluate(() => !document.querySelector('.zoom').open), "'닫기'를 누르면 닫힘");
  await page.click(pd + ' .thumbs button >> nth=0');

  await page.click(pd + ' .share');
  await page.waitForTimeout(200);
  say((await page.textContent(pd + ' .share-msg')).length > 0, `'이 옷 주소 보내기'를 누르면 알림 글이 뜸 (${(await page.textContent(pd + ' .share-msg')).slice(0, 14)}…)`);

  if (view === 'now') {
    const n = await page.evaluate(s => document.querySelectorAll(s + ' .rent,' + s + ' .buy,' + s + ' .sbtn,' + s + ' .pd-price').length, pd);
    say(n === 0, '지금 있는 것만: 값, 호수, 대여와 구매 단추가 없음');
    say(await page.locator('.buybar').isHidden(), '지금 있는 것만: 붙어 따라오는 단추가 없음');
    return;
  }
  const href = () => page.getAttribute(pd + ' .cta .rent', 'href');
  say((await href()) === '#apply?item=d08&color=rd', `호수를 고르기 전의 신청 주소 (${await href()})`);
  await page.click(pd + ' .sbtn[data-v="b"]');
  say((await href()).endsWith('&size=b') && (await page.textContent(pd + ' .size-note')).includes('호수 나'), `호수를 고르면 신청 주소와 알림에 적힘 (${await href()})`);
  say((await page.locator(pd + ' .sbtn[aria-pressed="true"]').count()) === 1, '호수는 하나만 골라짐');
  await page.click(pd + ' .sbtn[data-v="d"]', { force: true });
  say((await page.getAttribute(pd + ' .sbtn[data-v="b"]', 'aria-pressed')) === 'true' && (await page.getAttribute(pd + ' .sbtn[data-v="d"]', 'aria-pressed')) === 'false', '지금 없는 호수는 눌러도 골라지지 않음');
  await page.click(pd + ' .sbtn[data-v="c"]');
  say(await page.locator(pd + ' .cta .rent').isHidden() && await page.locator(pd + ' .cta .buy').isVisible() && (await page.textContent(pd + ' .size-note')).includes('구매만'), "구매만 되는 호수를 고르면 '대여 예약 신청'이 빠지고 까닭이 글로 보임");
  await page.click(pd + ' .sbtn[data-v="c"]');
  say(await page.locator(pd + ' .cta .rent').isVisible() && (await href()) === '#apply?item=d08&color=rd', '다시 누르면 풀림');
  await page.click(pd + ' .help summary');
  say(await page.locator(pd + ' .help .links a').first().isVisible(), "'호수를 모르겠으면'을 누르면 갈 길이 보임");

  await page.click(pd + ' .sbtn[data-v="a"]');
  if (width < 800) {
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150);
    await page.evaluate(s => document.querySelector(s + ' .cta').scrollIntoView({ block: 'center' }), pd); await page.waitForTimeout(200);
    say(await page.locator('.buybar').isHidden(), '단추 묶음이 화면 안에 있을 때는 아래에 붙는 단추가 없음(같은 단추가 두 번 보이지 않음)');
    await page.setViewportSize({ width, height: 1500 });
    await page.evaluate(s => window.scrollTo(0, document.querySelector(s + ' .sizes').getBoundingClientRect().top + scrollY - 300), pd);
    await page.screenshot({ path: path.join(shots, '상세_390_호수고른모습.jpg'), type: 'jpeg', quality: 80 });
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => document.getElementById('h-rules').scrollIntoView()); await page.waitForTimeout(250);
    const b = await page.evaluate(() => { const el = document.querySelector('.buybar'), r = el.getBoundingClientRect(); return { hidden: el.hidden, bottom: Math.round(innerHeight - r.bottom), h: Math.round(r.height), href: el.querySelector('.rent').getAttribute('href') }; });
    say(!b.hidden && b.bottom === 0 && b.href.endsWith('&size=a'), `아래로 내리면 '대여 예약 신청'과 '구매하기'가 화면 아래에 붙음 (높이 ${b.h}, 고른 호수가 주소에 적힘)`);
    const covered = await page.evaluate(() => { const bar = document.querySelector('.buybar').getBoundingClientRect(); window.scrollTo(0, document.documentElement.scrollHeight); const last = document.querySelector('.foot-legal').getBoundingClientRect(); return last.bottom > bar.top; });
    say(!covered, '맨 아래까지 내려도 붙은 단추가 맨 아래 글을 가리지 않음');
    await page.screenshot({ path: path.join(shots, '상세_390_붙어따라오는단추.jpg'), type: 'jpeg', quality: 80 });
    await page.evaluate(() => document.getElementById('h-rules').scrollIntoView()); await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(shots, '상세_390_알아둘것.jpg'), type: 'jpeg', quality: 80 });
  } else {
    await page.evaluate(() => document.getElementById('h-rules').scrollIntoView()); await page.waitForTimeout(200);
    say(await page.locator('.buybar').isHidden(), '넓은 화면에서는 아래에 붙는 단추가 없음');
  }
  const small = await page.evaluate(() => [...document.querySelectorAll('a,button')].filter(el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.classList.contains('skip') && (b.height < 44 || b.width < 44); }).map(el => el.textContent.trim().slice(0, 20)));
  say(small.length === 0, `눌러 본 뒤에도 44px 보다 작은 단추 없음 ${small.join(' | ')}`);
  const sc = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  say(sc <= 0, `눌러 본 뒤에도 가로 스크롤 없음 (${sc})`);
}

// 안내 시안(대여안내, 매장)만: 화면 안의 바로 가기가 닿는지, 지금 있는 것만에 점선 칸이 없는지, 메뉴 표시.
async function guideTests(page, width, view, say, name) {
  const r = await page.evaluate(() => {
    const vis = el => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
    const inpage = [...document.querySelectorAll('a[href^="#"]')].filter(a => a.getAttribute('href').length > 1 && vis(a));
    return {
      links: inpage.length,
      dead: inpage.filter(a => { const t = document.getElementById(a.getAttribute('href').slice(1)); return !t || !vis(t); }).map(a => a.getAttribute('href')),
      slots: [...document.querySelectorAll('.slot,.hold')].filter(vis).length,
      cur: [...document.querySelectorAll('[aria-current="page"]')].filter(vis).map(a => a.textContent.replace(/\s+/g, ' ').trim()),
      h1: [...document.querySelectorAll('h1')].filter(vis).length,
      secs: [...document.querySelectorAll('main h2')].filter(vis).map(h => h.textContent.trim()),
    };
  });
  say(r.h1 === 1, `큰 제목이 하나 (${r.h1})`);
  say(r.dead.length === 0, `화면 안의 바로 가기 ${r.links}개가 모두 보이는 칸에 닿음 ${r.dead.join(', ')}`);
  if (view === 'now') say(r.slots === 0, `지금 있는 것만: 점선 칸이 하나도 없음 (${r.slots})`);
  else say(r.slots > 0, `다 채워진 모습: 점선 칸 ${r.slots}개`);
  const want = name === '대여안내' ? '대여 안내' : '매장';
  // 휴대폰의 '지금 있는 것만'은 아래 띠가 없고 메뉴가 접혀 있어 표시가 보이는 곳이 없다
  if (name === '대여안내' && view === 'now' && width < 800) say(r.cur.length === 0, '접힌 메뉴 밖에는 지금 화면 표시가 없음');
  else if (name === '대여안내' || view === 'full') say(r.cur.length > 0 && r.cur.every(t => t.startsWith(want)), `메뉴에 지금 화면이 표시됨 (${r.cur.join(', ')})`);
  else say(r.cur.length === 0 && await page.evaluate(() => ![...document.querySelectorAll('a')].some(a => { const b = a.getBoundingClientRect(); return b.width > 0 && a.textContent.includes('피팅 예약'); })), "지금 있는 것만: 머리, 메뉴, 맨 아래 어디에도 '매장 피팅 예약'이 없음");
  console.log('       보이는 칸: ' + r.secs.join(' / '));
  if (name === '대여안내' && view === 'full') {
    await page.click('.toc a[href="#cancel"]'); await page.waitForTimeout(150);
    const top = await page.evaluate(() => Math.round(document.getElementById('cancel').getBoundingClientRect().top));
    say(top >= 0 && top < 80, `'취소와 환불' 바로 가기를 누르면 그 칸이 화면 위에 옴 (위에서 ${top}px)`);
    const t = await page.evaluate(() => { const tb = document.querySelector('.tbl'); return { rows: tb.tBodies[0].rows.length, w: Math.round(tb.getBoundingClientRect().width), vw: document.documentElement.clientWidth }; });
    say(t.rows === 4 && t.w <= t.vw, `취소 표가 글자 표 네 줄이고 화면 안에 들어옴 (폭 ${t.w} / ${t.vw})`);
    if (width === 390) { await page.screenshot({ path: path.join(shots, '대여안내_390_취소표.jpg'), type: 'jpeg', quality: 80 }); }
  }
}

(async () => {
  const browser = await chromium.launch();
  let bad = 0;
  const say = (ok, msg) => { if (!ok) bad++; console.log((ok ? '  됨  ' : '  안 됨 ') + msg); };

  for (const width of [390, 1440]) {
    for (const view of ['full', 'now']) {
      for (const font of ['a']) { // 제목 글꼴 후보 셋은 2026-12-14 에 없앰(한글은 모두 본문 글꼴)
        const page = await browser.newPage({ viewport: { width, height: width < 800 ? 844 : 900 }, deviceScaleFactor: font === 'a' ? 2 : 1 });
        await page.goto(url);
        await page.evaluate(([v, f]) => { document.body.dataset.view = v; }, [view, font]);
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
          out.font = fam + ' ' + document.fonts.check('700 20px "' + fam + '"') + ' / 로고 ' + getComputedStyle(document.querySelector('.logo b')).fontFamily.split(',')[0] + ' ' + document.fonts.check('700 20px "로고"');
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
        // 상세의 붙어 따라오는 단추는 긴 그림 한가운데에 찍히므로 긴 그림에서는 감춘다(따로 찍은 그림이 있음)
        const hideBar = name === '상세' ? await page.addStyleTag({ content: '.buybar{display:none !important}' }) : null;
        if (font === 'a') await page.screenshot({ path: path.join(shots, `${name}_${width}_${view === 'full' ? '다채운모습' : '지금있는것만'}.jpg`), fullPage: true, type: 'jpeg', quality: 78 });
        if (hideBar) await hideBar.evaluate(el => el.remove());
        if (width === 390 && view === 'full' && font === 'a') {
          await page.click('.menu-btn');
          const open = await page.evaluate(() => !document.getElementById('panel').hidden && document.querySelector('.menu-btn').getAttribute('aria-expanded') === 'true');
          say(open, '메뉴 단추를 누르면 펼쳐짐');
          if (name === '홈') await page.screenshot({ path: path.join(shots, `${name}_390_메뉴펼침.jpg`), clip: { x: 0, y: 0, width: 390, height: 1100 }, type: 'jpeg', quality: 80 });
        }
        // 홈 시안만: 로고 글자를 '나'(간판 같은 고딕)로 바꿔도 글꼴이 걸리고 머리가 흐트러지지 않는지 (C4c)
        if (name === '홈') {
          if (await page.evaluate(() => document.querySelector('.menu-btn').getAttribute('aria-expanded') === 'true')) await page.click('.menu-btn');
          const headH = () => page.evaluate(() => Math.round(document.querySelector('.head').getBoundingClientRect().height));
          const before = await headH();
          await page.click('#pick-logo button[data-v="b"]');
          await page.evaluate(() => document.fonts.ready);
          const g = await page.evaluate(() => {
            const vis = el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
            const logos = [...document.querySelectorAll('.logo')].filter(vis);
            return {
              fam: logos.map(l => getComputedStyle(l.querySelector('b')).fontFamily.split(',')[0].replace(/"/g, '')),
              ok: document.fonts.check('700 20px "로고나"', 'mamikids'),
              loaded: [...document.fonts].some(f => f.family.replace(/"/g, '') === '로고나' && f.status === 'loaded'),
              scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              small: logos.filter(l => { const b = l.getBoundingClientRect(); return b.height < 44 || b.width < 44; }).length,
              pressed: document.querySelector('#pick-logo button[data-v="b"]').getAttribute('aria-pressed'),
            };
          });
          const after = await headH();
          say(g.pressed === 'true' && g.fam.length === 2 && g.fam.every(f => f === '로고나') && g.ok && g.loaded, `로고 '나'로 바꾸면 머리와 맨 아래 로고에 간판 같은 고딕이 걸림 (${g.fam.join(', ')})`);
          say(g.scroll <= 0 && g.small === 0 && Math.abs(after - before) <= 2, `로고 '나'에서도 가로 스크롤이 없고 머리 높이가 그대로 (${before} → ${after})`);
          if (axePath) {
            const v = await page.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.map(x => `${x.id}(${x.nodes.length})`));
            say(v.length === 0, `로고 '나'에서 axe 접근성 검사 ${v.length ? v.join(', ') : '걸린 것 없음'}`);
          }
          await page.click('#pick-logo button[data-v="a"]');
        }
        if (name === '목록' && font === 'a') await listTests(page, width, view, say, shots);
        if (name === '상세' && font === 'a') await detailTests(page, width, view, say, shots);
        if ((name === '대여안내' || name === '매장') && font === 'a') await guideTests(page, width, view, say, name);
        await page.close();
      }
    }
  }
  await browser.close();
  console.log(bad ? `\n안 된 것 ${bad}개` : '\n모두 됨');
  process.exit(bad ? 1 : 0);
})();
