// 빌드한 사이트를 브라우저로 열어 화면을 본다. 시안의 검사 둘(docs/시안/도구/check-mock.cjs, check-more.cjs)을 사이트용으로 옮긴 것.
// 두 가지 빌드를 본다: 진짜(_site. 지금 올라갈 모습)와 본보기(_site_sample. 메뉴가 다 서고 연락처와 회사 정보가 다 찬 모습. 올라가지 않음).
// 보는 것: 390 과 1440 폭, 사이 폭(320, 360, 768, 1024, 1280)의 가로 스크롤, 넘친 글자, 화면 밖으로 나간 것, 44px 보다 작은 단추,
//          깨진 사진, 글꼴이 실제로 걸렸는지, 글자 대비와 접근성(axe), 골드 글자, 글자만 150% 로 키웠을 때,
//          키보드 Tab 만으로 다니기(초점 표시, 아래 띠에 가리지 않는지), 휴대폰 메뉴 펼치기, 제목 차례.
// 쓰는 법: npm run check:screens   (화면 그림도 남기려면 npm run shots → docs/화면/)
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { createServer } from "node:http";
import { execSync } from "node:child_process";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { join, extname } from "node:path";

const SHOTS = process.argv.includes("--shots");
const PAGES = ["/", "/404.html"]; // 페이지가 늘면 여기에 더한다
const BUILDS = [
  { name: "진짜", dir: "_site", sample: false },
  { name: "본보기", dir: "_site_sample", sample: true },
];
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".ico": "image/x-icon", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8" };

if (!existsSync("_site")) { console.error("_site 폴더가 없어요. 먼저 npm run build 를 실행하세요."); process.exit(1); }
execSync("npx eleventy --quiet", { env: { ...process.env, FORMAL_SAMPLE: "1" }, stdio: "inherit" });

// 작은 파일 서버. 없는 주소는 Cloudflare 설정(wrangler.jsonc)처럼 404.html 을 내준다.
function serve(dir) {
  return new Promise((done) => {
    const server = createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (p.endsWith("/")) p += "index.html";
      let file = join(dir, p);
      let code = 200;
      if (!existsSync(file) || !statSync(file).isFile()) { file = join(dir, "404.html"); code = 404; }
      res.writeHead(code, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
      res.end(readFileSync(file));
    });
    server.listen(0, "127.0.0.1", () => done(server));
  });
}

// 화면 안에서 재는 것
const basic = () => {
  const vis = (el) => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== "none" && s.visibility !== "hidden" && b.width > 0 && b.height > 0; };
  const cw = document.documentElement.clientWidth;
  return {
    scroll: document.documentElement.scrollWidth - cw,
    small: [...document.querySelectorAll("a,button,summary,input,select,textarea")].filter(vis).filter((el) => !el.classList.contains("skip")).map((el) => { const b = el.getBoundingClientRect(); return { t: el.textContent.trim().slice(0, 14), w: Math.round(b.width), h: Math.round(b.height) }; }).filter((x) => x.h < 44 || x.w < 44),
    over: [...document.querySelectorAll("h1,h2,h3,p,a,span,li,button,th,td,dt,dd")].filter(vis).filter((el) => !el.classList.contains("vh")).filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline").map((el) => el.textContent.trim().slice(0, 16)),
    out: [...document.querySelectorAll("body *")].filter(vis).filter((el) => !el.classList.contains("skip") && !el.closest(".vh")).filter((el) => { const b = el.getBoundingClientRect(); return b.right > cw + 1 || b.left < -1; }).map((el) => el.tagName + "." + el.className).slice(0, 4),
    broken: [...document.images].filter((i) => !(i.complete && i.naturalWidth > 0)).map((i) => i.getAttribute("src")),
    gold: [...document.querySelectorAll("body *")].filter(vis).filter((el) => [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && /217, 162, 27/.test(getComputedStyle(el).color)).length,
  };
};

const browser = await chromium.launch();
let bad = 0, n = 0;
const say = (ok, msg) => { n++; if (!ok) { bad++; console.log("  안 됨 " + msg); } else if (process.argv.includes("--all")) console.log("  됨  " + msg); };

for (const build of BUILDS) {
  const server = await serve(build.dir);
  const base = `http://127.0.0.1:${server.address().port}`;
  const open = async (url, width, height) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    page.on("close", () => context.close().catch(() => {}));
    const failed = [];
    page.on("requestfailed", (r) => failed.push(r.url()));
    page.on("response", (r) => { if (r.status() >= 400 && !(url === "/404.html" && r.url().endsWith("/404.html"))) failed.push(r.status() + " " + r.url()); });
    page.on("pageerror", (e) => failed.push("스크립트 오류: " + e.message));
    await page.goto(base + url, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    return { page, failed };
  };

  for (const url of PAGES) {
    const tag = `[${build.name} ${url}]`;
    console.log(`${tag}`);

    // 1. 390 과 1440: 기본 검사, 글꼴, 접근성, 그림
    for (const [w, h] of [[390, 844], [1440, 900]]) {
      const { page, failed } = await open(url, w, h);
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 30)); } window.scrollTo(0, 0); });
      const r = await page.evaluate(basic);
      say(failed.length === 0, `${tag} 폭 ${w}: 못 받은 파일이나 스크립트 오류 없음 ${failed.slice(0, 3).join(" | ")}`);
      say(r.scroll <= 0 && r.over.length === 0 && r.out.length === 0, `${tag} 폭 ${w}: 가로 스크롤, 넘친 글자, 화면 밖으로 나간 것 없음 ${r.scroll > 0 ? "스크롤 " + r.scroll : ""} ${r.over.join(" | ")} ${r.out.join(" | ")}`);
      say(r.small.length === 0, `${tag} 폭 ${w}: 44px 보다 작은 단추와 링크 없음 ${JSON.stringify(r.small.slice(0, 4))}`);
      say(r.broken.length === 0, `${tag} 폭 ${w}: 깨진 사진 없음 ${r.broken.join(" | ")}`);
      say(r.gold === 0, `${tag} 폭 ${w}: 골드 글자 없음 (${r.gold})`);
      const fonts = await page.evaluate(() => ({
        body: document.fonts.check('16px "Pretendard Variable"', "가나다 abc") && [...document.fonts].some((f) => f.family.includes("Pretendard") && f.status === "loaded"),
        logo: [...document.fonts].some((f) => f.family.includes("Formal Logo") && f.status === "loaded"),
      }));
      say(fonts.body && fonts.logo, `${tag} 폭 ${w}: 본문 글꼴과 로고 글꼴이 실제로 걸림 (본문 ${fonts.body}, 로고 ${fonts.logo})`);
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
      say(axe.violations.length === 0, `${tag} 폭 ${w}: 접근성(axe) 걸린 것 없음 ${axe.violations.map((v) => v.id + "(" + v.nodes.length + ")").join(", ")}`);
      const bar = await page.evaluate(() => { const b = document.querySelector(".bar"); return b ? getComputedStyle(b).display !== "none" : false; });
      const menuBtn = await page.evaluate(() => { const b = document.querySelector(".menu-btn"); return b ? getComputedStyle(b).display !== "none" : false; });
      if (build.sample) say(w < 960 ? bar && menuBtn : !bar && !menuBtn, `${tag} 폭 ${w}: 아래 띠와 메뉴 단추가 휴대폰에만 있음 (띠 ${bar}, 단추 ${menuBtn})`);
      else say(!bar && !menuBtn, `${tag} 폭 ${w}: 번호와 페이지가 없는 지금은 아래 띠와 메뉴 단추가 없음`);
      if (bar) {
        const covered = await page.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); const last = document.querySelector(".foot .wrap").lastElementChild.getBoundingClientRect(); const b = document.querySelector(".bar").getBoundingClientRect(); return last.bottom > b.top + 1; });
        say(!covered, `${tag} 폭 ${w}: 맨 아래 글이 아래 띠에 가리지 않음`);
      }
      if (SHOTS) {
        mkdirSync("docs/화면", { recursive: true });
        const nm = url === "/" ? "홈" : url.replace(/\W+/g, "");
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `docs/화면/${nm}_${w}_${build.sample ? "본보기값" : "지금"}.jpg`, type: "jpeg", quality: 78, fullPage: true });
      }
      await page.close();
    }

    // 2. 사이 폭
    for (const [w, h] of [[320, 568], [360, 640], [768, 1024], [1024, 768], [1280, 800]]) {
      const { page } = await open(url, w, h);
      const r = await page.evaluate(basic);
      say(r.scroll <= 0 && r.over.length === 0 && r.out.length === 0 && r.small.length === 0, `${tag} 폭 ${w}: 가로 스크롤, 넘친 글자, 화면 밖, 작은 단추 없음 ${r.scroll > 0 ? "스크롤 " + r.scroll : ""} ${r.over.join(" | ")} ${r.out.join(" | ")} ${r.small.length ? JSON.stringify(r.small.slice(0, 4)) : ""}`);
      await page.close();
    }

    // 3. 글자만 150% 로 키웠을 때
    for (const w of [390, 1440]) {
      const { page } = await open(url, w, w < 800 ? 844 : 900);
      await page.evaluate(() => { const all = [...document.querySelectorAll("body, body *")]; const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize)); all.forEach((el, i) => { el.style.fontSize = sizes[i] * 1.5 + "px"; }); });
      const r = await page.evaluate(basic);
      const clip = await page.evaluate(() => [...document.querySelectorAll("main *, header *, footer *")].filter((el) => { const s = getComputedStyle(el); return (s.overflow === "hidden" || s.overflowY === "hidden") && !el.classList.contains("vh") && el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 0 && !el.querySelector("img"); }).map((el) => el.tagName + "." + el.className).slice(0, 4));
      say(r.scroll <= 0 && r.over.length === 0 && r.out.length === 0 && clip.length === 0, `${tag} 폭 ${w}, 글자 150%: 가로 스크롤, 넘친 글자, 잘린 글자 없음 ${r.scroll > 0 ? "스크롤 " + r.scroll : ""} ${r.over.join(" | ")} ${r.out.join(" | ")} ${clip.join(" | ")}`);
      await page.close();
    }

    // 4. 키보드만으로 다니기
    for (const w of [390, 1440]) {
      const { page } = await open(url, w, w < 800 ? 844 : 900);
      const want = await page.evaluate(() => {
        const vis = (el) => { const s = getComputedStyle(el); const b = el.getBoundingClientRect(); return s.display !== "none" && s.visibility !== "hidden" && b.width > 0 && b.height > 0; };
        const els = [...document.querySelectorAll("a[href],button,summary,input,select,textarea")].filter((el) => !el.disabled && (vis(el) || el.classList.contains("skip"))).filter((el) => el.tagName === "SUMMARY" || !el.closest("details:not([open])"));
        els.forEach((el, i) => { el.dataset.k = i; });
        return els.length;
      });
      const seen = new Set(); const noRing = [], covered = [];
      let first = null;
      for (let i = 0; i < want + 20; i++) {
        await page.keyboard.press("Tab");
        const f = await page.evaluate(() => {
          const el = document.activeElement; if (!el || el === document.body) return null;
          const s = getComputedStyle(el), b = el.getBoundingClientRect();
          const fixed = [...document.querySelectorAll(".bar,.buybar")].filter((x) => { const c = getComputedStyle(x); return c.display !== "none" && c.position === "fixed" && !x.hidden && !x.contains(el); }).map((x) => x.getBoundingClientRect());
          const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
          // 초점 줄이 그려지는 자리의 바탕: 줄이 안쪽이면 자기 바탕, 바깥이면 부모 쪽 바탕
          let bgEl = parseFloat(s.outlineOffset) < 0 ? el : el.parentElement, bg = "rgb(255, 255, 255)";
          for (; bgEl; bgEl = bgEl.parentElement) { const c = getComputedStyle(bgEl).backgroundColor; if (!/rgba\(.*, 0\)|transparent/.test(c)) { bg = c; break; } }
          const l1 = lum(s.outlineColor), l2 = lum(bg), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          return { k: el.dataset.k, t: el.textContent.trim().slice(0, 14), ring: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2 && ratio >= 3, hid: fixed.some((r) => b.bottom > r.top + 1 && b.top < r.bottom), off: b.bottom < 0 || b.top > innerHeight };
        });
        if (!f) break;
        if (first === null) first = f.t;
        if (f.k !== undefined) { if (seen.has(f.k)) break; seen.add(f.k); }
        if (!f.ring) noRing.push(f.t);
        if (f.hid || f.off) covered.push(f.t);
      }
      const skipText = await page.textContent("a.skip");
      say(first === skipText.trim().slice(0, 14), `${tag} 폭 ${w}, 키보드: 맨 처음 닿는 것이 '${skipText}' (${first})`);
      say(seen.size === want, `${tag} 폭 ${w}, 키보드: Tab 만으로 누를 수 있는 곳 ${want}곳에 모두 닿음 (${seen.size})`);
      say(noRing.length === 0, `${tag} 폭 ${w}, 키보드: 닿은 곳마다 초점 표시가 있고 바탕과의 대비가 3 을 넘음 ${noRing.slice(0, 4).join(" | ")}`);
      say(covered.length === 0, `${tag} 폭 ${w}, 키보드: 초점이 아래 띠에 가리거나 화면 밖에 있지 않음 ${covered.slice(0, 5).join(" | ")}`);
      if (w === 390 && build.sample) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.focus(".menu-btn"); await page.keyboard.press("Enter");
        const opened = await page.evaluate(() => !document.getElementById("panel").hidden && document.querySelector(".menu-btn").getAttribute("aria-expanded") === "true");
        const quickHidden = await page.evaluate(() => getComputedStyle(document.querySelector(".quick-nav")).display === "none");
        const r = await page.evaluate(basic);
        await page.keyboard.press("Tab");
        const inPanel = await page.evaluate(() => !!document.activeElement.closest("#panel"));
        say(opened && inPanel && quickHidden, `${tag} 폭 390, 키보드: 메뉴 단추를 Enter 로 펼치면 옷 칸 줄이 숨고 다음 Tab 이 메뉴 안으로 들어감 (${opened}, ${inPanel}, ${quickHidden})`);
        say(r.small.length === 0 && r.scroll <= 0, `${tag} 폭 390: 펼친 메뉴에 작은 단추와 가로 스크롤 없음 ${JSON.stringify(r.small.slice(0, 3))}`);
        if (SHOTS && url === "/") await page.screenshot({ path: "docs/화면/홈_390_본보기값_메뉴펼침.jpg", type: "jpeg", quality: 78 });
        await page.keyboard.press("Escape");
        const closed = await page.evaluate(() => document.getElementById("panel").hidden && document.activeElement.classList.contains("menu-btn"));
        say(closed, `${tag} 폭 390, 키보드: Esc 로 메뉴가 접히고 초점이 메뉴 단추로 돌아옴`);
      }
      await page.close();
    }

    // 5. 제목 차례, 본문 바로가기, 그림의 가로세로 값
    const { page } = await open(url, 390, 844);
    const s = await page.evaluate(() => {
      const vis = (el) => { const st = getComputedStyle(el); const b = el.getBoundingClientRect(); return st.display !== "none" && st.visibility !== "hidden" && b.width > 0 && b.height > 0; };
      const hs = [...document.querySelectorAll("main h1,main h2,main h3,main h4")].filter(vis).map((h) => +h.tagName[1]);
      let jump = 0; for (let i = 1; i < hs.length; i++) if (hs[i] - hs[i - 1] > 1) jump++;
      const imgs = [...document.images].filter(vis);
      return { h1: [...document.querySelectorAll("h1")].filter(vis).length, first: hs[0], jump, skip: !!document.querySelector('a.skip[href="#main"]') && !!document.getElementById("main"), nosize: imgs.filter((i) => !i.getAttribute("width") || !i.getAttribute("height")).length, empty: [...document.querySelectorAll("main section, main ul, main ol")].filter((el) => !el.textContent.trim() && !el.querySelector("img")).length };
    });
    say(s.h1 === 1 && s.first === 1 && s.jump === 0, `${tag} 큰 제목이 하나이고 제목 단계를 건너뛰지 않음 (h1 ${s.h1}개, 건너뜀 ${s.jump})`);
    say(s.skip && s.nosize === 0, `${tag} '본문 바로가기'가 본문에 닿고 그림마다 가로세로 값이 있음`);
    say(s.empty === 0, `${tag} 글이 없는 빈 칸이 없음 (${s.empty})`);
    await page.close();
  }

  // 없는 주소로 들어오면 안내 페이지가 나오는지
  const { page } = await open("/no-such-page/", 390, 844);
  const h1 = await page.textContent("h1");
  const ui = JSON.parse(readFileSync("src/_data/ui.json", "utf8"));
  say(h1.trim() === ui.notFound.title, `[${build.name}] 없는 주소로 들어오면 '${ui.notFound.title}'가 나옴 (${h1.trim()})`);
  await page.click("main a.btn");
  say(new URL(page.url()).pathname === "/", `[${build.name}] 안내의 첫 단추가 홈으로 감`);
  await page.close();
  server.close();
}

await browser.close();
console.log(bad ? `\n${n}줄 가운데 안 된 것 ${bad}개` : `\n화면 검사 ${n}줄 모두 통과`);
process.exit(bad ? 1 : 0);
