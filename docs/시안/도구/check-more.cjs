// 시안 점검(C5)에서 더 보는 것. check-mock.cjs 가 390 과 1440 폭만 보므로 그 밖의 것을 여기서 본다.
// 쓰는 법: node docs/시안/도구/check-more.cjs [시안 이름]   (이름이 없으면 다섯 시안 모두)
// 보는 것: 사이 폭(320, 360, 768, 1024, 1280)의 가로 스크롤과 넘침과 작은 단추, 글자만 150% 로 키웠을 때,
//          키보드 Tab 만으로 다니기(모든 단추에 닿는지, 초점 표시가 보이는지, 아래 띠에 가리지 않는지),
//          제목 차례와 본문 바로가기, 사진의 가로세로 값, 지금 있는 것만에 '피팅'이 남았는지, 손님 글의 금지 낱말.
const { chromium } = require('playwright');
const path = require('path');
const dir = path.resolve(__dirname, '..');
const names = process.argv[2] ? [process.argv[2]] : ['홈', '목록', '상세', '대여안내', '매장'];

const basic = () => {
  const vis = el => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
  const cw = document.documentElement.clientWidth;
  return {
    scroll: document.documentElement.scrollWidth - cw,
    small: [...document.querySelectorAll('a,button,summary')].filter(vis).filter(el => !el.classList.contains('skip')).map(el => { const b = el.getBoundingClientRect(); return { t: el.textContent.trim().slice(0, 14), w: Math.round(b.width), h: Math.round(b.height) }; }).filter(x => x.h < 44 || x.w < 44),
    over: [...document.querySelectorAll('h1,h2,h3,p,a,span,li,button,th,td,dt,dd')].filter(vis).filter(el => !el.classList.contains('vh')).filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline').map(el => el.textContent.trim().slice(0, 16)),
    out: [...document.querySelectorAll('body *')].filter(vis).filter(el => !el.classList.contains('skip') && !el.closest('.vh')).filter(el => { const b = el.getBoundingClientRect(); return b.right > cw + 1 || b.left < -1; }).map(el => el.tagName + '.' + el.className).slice(0, 4),
  };
};

(async () => {
  const browser = await chromium.launch();
  let bad = 0, n = 0;
  const say = (ok, msg) => { n++; if (!ok) bad++; console.log((ok ? '  됨  ' : '  안 됨 ') + msg); };
  const open = async (name, width, height, view) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto('file://' + path.join(dir, name + '.html'));
    await page.evaluate(v => { document.body.dataset.view = v; }, view);
    await page.evaluate(() => document.fonts.ready);
    return page;
  };

  for (const name of names) {
    for (const view of ['full', 'now']) {
      console.log(`\n[${name}] 보기 ${view}`);
      // 1. 사이 폭
      for (const [w, h] of [[320, 568], [360, 640], [768, 1024], [1024, 768], [1280, 800]]) {
        const page = await open(name, w, h, view);
        const r = await page.evaluate(basic);
        say(r.scroll <= 0 && r.over.length === 0 && r.out.length === 0 && r.small.length === 0, `폭 ${w}: 가로 스크롤, 넘친 글자, 화면 밖, 작은 단추 없음 ${r.scroll > 0 ? '스크롤 ' + r.scroll : ''} ${r.over.join(' | ')} ${r.out.join(' | ')} ${r.small.length ? JSON.stringify(r.small.slice(0, 4)) : ''}`);
        await page.close();
      }
      // 2. 글자만 150%
      for (const w of [390, 1440]) {
        const page = await open(name, w, w < 800 ? 844 : 900, view);
        await page.evaluate(() => { const all = [...document.querySelectorAll('body, body *')]; const sizes = all.map(el => parseFloat(getComputedStyle(el).fontSize)); all.forEach((el, i) => { el.style.fontSize = (sizes[i] * 1.5) + 'px'; }); });
        const r = await page.evaluate(basic);
        const clip = await page.evaluate(() => [...document.querySelectorAll('main *, header *, footer *')].filter(el => { const s = getComputedStyle(el); return (s.overflow === 'hidden' || s.overflowY === 'hidden') && !el.classList.contains('vh') && el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 0 && !el.querySelector('img'); }).map(el => el.tagName + '.' + el.className).slice(0, 4));
        say(r.scroll <= 0 && r.over.length === 0 && r.out.length === 0 && clip.length === 0, `폭 ${w}, 글자 150%: 가로 스크롤, 넘친 글자, 잘린 글자 없음 ${r.scroll > 0 ? '스크롤 ' + r.scroll : ''} ${r.over.join(' | ')} ${r.out.join(' | ')} ${clip.join(' | ')}`);
        await page.close();
      }
      // 3. 키보드
      for (const w of [390, 1440]) {
        const page = await open(name, w, w < 800 ? 844 : 900, view);
        const want = await page.evaluate(() => {
          const vis = el => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
          const els = [...document.querySelectorAll('a[href],button,summary,input,select,textarea')].filter(el => !el.closest('.mock') && !el.disabled && (vis(el) || el.classList.contains('skip'))).filter(el => el.tagName === 'SUMMARY' || !el.closest('details:not([open])')) // 접힌 칸 안의 링크는 펼친 뒤에 닿는 것이라 뺀다;
          els.forEach((el, i) => { el.dataset.k = i; });
          return els.length;
        });
        await page.evaluate(() => { document.querySelector('.mock button').focus(); });
        const seen = new Set(); const noRing = [], covered = [];
        let first = null;
        for (let i = 0; i < want + 40; i++) {
          await page.keyboard.press('Tab');
          const f = await page.evaluate(() => {
            const el = document.activeElement; if (!el || el === document.body) return null;
            if (el.closest('.mock')) return { mock: true };
            const s = getComputedStyle(el), b = el.getBoundingClientRect();
            const fixed = [...document.querySelectorAll('.bar,.buybar')].filter(x => { const c = getComputedStyle(x); return c.display !== 'none' && c.position === 'fixed' && !x.hidden && !x.contains(el); }).map(x => x.getBoundingClientRect());
            const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => x / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
            // 초점 줄이 그려지는 자리의 바탕: 줄이 안쪽이면 자기 바탕, 바깥이면 부모 쪽 바탕
            let bgEl = parseFloat(s.outlineOffset) < 0 ? el : el.parentElement, bg = 'rgb(255, 255, 255)';
            for (; bgEl; bgEl = bgEl.parentElement) { const c = getComputedStyle(bgEl).backgroundColor; if (!/rgba\(.*, 0\)|transparent/.test(c)) { bg = c; break; } }
            const l1 = lum(s.outlineColor), l2 = lum(bg), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
            return { k: el.dataset.k, t: el.textContent.trim().slice(0, 14), ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && ratio >= 3, hid: fixed.some(r => b.bottom > r.top + 1 && b.top < r.bottom), off: b.bottom < 0 || b.top > innerHeight };
          });
          if (!f) break;
          if (f.mock) continue;
          if (first === null) first = f.t;
          if (f.k !== undefined) { if (seen.has(f.k)) break; seen.add(f.k); } else console.log("       표시 없는 곳: " + f.t);
          if (!f.ring) noRing.push(f.t);
          if (f.hid || f.off) covered.push(f.t);
        }
        say(first === '본문 바로가기', `폭 ${w}, 키보드: 맨 처음 닿는 것이 '본문 바로가기' (${first})`);
        const miss = await page.evaluate(ks => [...document.querySelectorAll('[data-k]')].filter(e => !ks.includes(e.dataset.k)).map(e => e.className + ':' + e.textContent.trim().slice(0, 12)), [...seen]);
        say(seen.size === want, `${miss.join(' / ')} 폭 ${w}, 키보드: Tab 만으로 누를 수 있는 곳 ${want}곳에 모두 닿음 (${seen.size})`);
        say(noRing.length === 0, `폭 ${w}, 키보드: 닿은 곳마다 초점 표시가 있고 바탕과의 대비가 3 을 넘음 ${noRing.slice(0, 4).join(' | ')}`);
        say(covered.length === 0, `폭 ${w}, 키보드: 초점이 아래에 붙은 띠에 가리거나 화면 밖에 있지 않음 ${covered.slice(0, 5).join(' | ')}`);
        if (w === 390) {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.focus('.menu-btn'); await page.keyboard.press('Enter');
          const o = await page.evaluate(() => !document.getElementById('panel').hidden);
          await page.keyboard.press('Tab');
          const inPanel = await page.evaluate(() => !!document.activeElement.closest('#panel'));
          say(o && inPanel, '폭 390, 키보드: 메뉴 단추를 Enter 로 펼치고 다음 Tab 이 메뉴 안으로 들어감');
        }
        await page.close();
      }
      // 4. 제목, 사진, 글
      const page = await open(name, 390, 844, view);
      const s = await page.evaluate(() => {
        const vis = el => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && b.width > 0 && b.height > 0; };
        const site = [...document.querySelectorAll('header.head, main, footer.foot, nav.bar, .buybar')];
        const hs = site.flatMap(x => [...x.querySelectorAll('h1,h2,h3,h4')]).filter(h => vis(h) || h.classList.contains('vh')).filter(h => !h.closest('[hidden]') && getComputedStyle(h.closest('.only-full,.only-now') || h).display !== 'none').map(h => +h.tagName[1]);
        let jump = 0; for (let i = 1; i < hs.length; i++) if (hs[i] - hs[i - 1] > 1) jump++;
        const h1n = site.flatMap(x => [...x.querySelectorAll('h1')]).filter(vis).length;
        document.querySelectorAll('.none').forEach(x => x.remove()); // 매장 시안의 '지금은 만들지 않아요' 설명 네모는 사이트에 없는 것
        const text = site.filter(vis).map(x => x.innerText).join('\n');
        const imgs = [...document.images].filter(vis);
        return {
          h1: h1n, jump,
          skip: !!document.querySelector('a.skip[href="#main"]') && !!document.getElementById('main'),
          nosize: imgs.filter(i => !i.getAttribute('width') || !i.getAttribute('height')).length,
          noalt: imgs.filter(i => !i.hasAttribute('alt')).length, imgs: imgs.length,
          eager: imgs.filter(i => i.loading !== 'lazy').length,
          fit: /피팅/.test(text), dot: /[·ㆍ・‧∙•]/.test(text),
          banned: (text.match(/국내 ?(생산|제작)|1위|최저가|휴먼3D|휴먼쓰리디|스쿨코러스|후기 \d|\d+명이/g) || []),
          gold: [...document.querySelectorAll('main *, header.head *, footer.foot *')].filter(vis).filter(el => [...el.childNodes].some(c => c.nodeType === 3 && c.textContent.trim()) && /217, 162, 27/.test(getComputedStyle(el).color)).length,
        };
      });
      say(s.h1 === 1 && s.jump === 0, `큰 제목이 하나이고 제목 단계를 건너뛰지 않음 (h1 ${s.h1}개, 건너뜀 ${s.jump})`);
      say(s.skip, "'본문 바로가기'가 본문에 닿음");
      say(s.nosize === 0 && s.noalt === 0, `보이는 사진 ${s.imgs}장 모두 가로세로 값과 대체 글 자리가 있음 (처음부터 받는 사진 ${s.eager}장)`);
      say(!s.dot && s.banned.length === 0 && s.gold === 0, `가운뎃점, '국내 생산', '1위', '최저가', 휴먼3D 쪽 이름, 금색 글자 없음 ${s.banned.join(', ')}`);
      if (view === 'now') say(!s.fit, "지금 있는 것만: 손님이 보는 곳 어디에도 '피팅'이 없음");
      await page.close();
    }
  }
  await browser.close();
  console.log(bad ? `\n${n}줄 가운데 안 된 것 ${bad}개` : `\n${n}줄 모두 됨`);
  process.exit(bad ? 1 : 0);
})();
