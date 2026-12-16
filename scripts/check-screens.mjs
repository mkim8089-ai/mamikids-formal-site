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
import { fakeWorld } from "./lib/fake-gas.mjs";

const SHOTS = process.argv.includes("--shots");
// 페이지가 늘면 여기에 더한다. 옷 화면은 모양이 다른 것을 고루 본다:
// 진짜: 옷 11벌의 목록, 5벌의 목록, 사진 여러 장인 상세, 한 장뿐인 상세(값이 다 빈 옷)
// 안내 화면(D3): 진짜는 값이 없어 칸이 적은 대여 안내와 토막 둘, 답이 있는 질문만 남은 자주 묻는 질문. 매장과 '돌려줄 때'는 페이지가 없어야 한다(none).
//               본보기는 칸이 다 선 대여 안내(표 둘), 돌려줄 때, 질문이 거의 다 선 자주 묻는 질문, 매장 피팅 예약.
// 신청서(D4b): 진짜는 대여 되는 옷, 연락처, 약관이 없어 페이지가 없어야 한다(none). 본보기는 신청서, 신청을 받았어요, 취소와 바꾸기 칸이 든 '신청한 뒤'.
// 본보기: 행사 페이지, 걸러 보기 묶음이 많은 목록, 옷이 한 벌뿐인 목록, 값이 다 찬 상세, 대여만 하는 옷, 준비 중인 옷
const BUILDS = [
  { name: "진짜", dir: "_site", sample: false, pages: ["/", "/404.html", "/dress/", "/suit/", "/p/d01/", "/p/s02/", "/rental/", "/rental/after/", "/rental/received/", "/faq/"], none: ["/store/", "/rental/return/", "/size/", "/about/", "/terms/", "/rental-terms/", "/privacy/", "/apply/", "/apply/done/"] },
  { name: "본보기", dir: "_site_sample", sample: true, pages: ["/", "/404.html", "/dol/", "/dress/", "/shoes/", "/p/d08/", "/p/d02/", "/p/d11/", "/p/d06/", "/p/s03/", "/rental/", "/rental/after/", "/rental/return/", "/faq/", "/store/", "/terms/", "/rental-terms/", "/privacy/", "/apply/", "/apply/done/"], none: [] },
];
const GUIDE = /^\/(rental|faq|store)\//;
const LEGAL = /^\/(terms|rental-terms|privacy)\//;
const shotName = (url) => (url.startsWith("/apply/") ? "신청_" + url.replace(/^\/|\/$/g, "").replace(/\//g, "_") : LEGAL.test(url) ? "약관_" + url.replace(/\//g, "") : GUIDE.test(url) ? "안내_" + url.replace(/^\/|\/$/g, "").replace(/\//g, "_") : url === "/" ? "홈" : url.startsWith("/p/") ? "상세_" + url.split("/")[2] : url === "/404.html" ? "404html" : "목록_" + url.replace(/\//g, ""));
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
    // 화면에 나와 있는 그림만 본다(넘기기 전의 사진은 보일 때 받는다)
    broken: [...document.images].filter(vis).filter((i) => !(i.complete && i.naturalWidth > 0)).map((i) => i.getAttribute("src")),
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

  for (const url of build.pages) {
    const isProduct = url.startsWith("/p/");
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
      // 메뉴 단추는 휴대폰에만. 아래 띠는 번호와 안내 페이지가 있을 때(본보기) 휴대폰에만, 옷 상세에서는 없음(대신 신청 단추가 붙는다)
      say(menuBtn === (w < 960), `${tag} 폭 ${w}: 메뉴 단추가 휴대폰에만 있음 (${menuBtn})`);
      say(bar === (build.sample && w < 960 && !isProduct), `${tag} 폭 ${w}: 아래 띠가 있어야 할 때만 있음 (${bar})`);
      if (bar) {
        const covered = await page.evaluate(() => { window.scrollTo(0, document.body.scrollHeight); const last = document.querySelector(".foot .wrap").lastElementChild.getBoundingClientRect(); const b = document.querySelector(".bar").getBoundingClientRect(); return last.bottom > b.top + 1; });
        say(!covered, `${tag} 폭 ${w}: 맨 아래 글이 아래 띠에 가리지 않음`);
      }
      if (SHOTS) {
        mkdirSync("docs/화면", { recursive: true });
        const nm = shotName(url);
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
        const els = [...document.querySelectorAll("a[href],button,summary,input,select,textarea")].filter((el) => !el.disabled && (vis(el) || el.classList.contains("skip"))).filter((el) => el.tagName === "SUMMARY" || !el.closest("details:not([open])")).filter((el) => !el.closest(".buybar")).filter((el) => el.type !== "radio" || el === document.querySelector(`input[type=radio][name="${el.name}"]`)); // 하나 고르기 묶음은 Tab 이 한 번만 닿는다(안에서는 화살표). // 붙어 따라오는 단추는 화면을 내리는 동안 나왔다 들어갔다 해서 세지 않는다(본문에 같은 단추가 있다)
        els.forEach((el, i) => { el.dataset.k = i; });
        return els.length;
      });
      const seen = new Set(); const noRing = [], covered = [];
      let first = null, last = null;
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
        // 날짜 칸은 Tab 이 칸 안의 년, 월, 일을 차례로 돌아서 같은 칸에 거듭 머문다
        if (f.k !== undefined) { if (f.k === last) continue; if (seen.has(f.k)) break; seen.add(f.k); last = f.k; }
        if (!f.ring) noRing.push(f.t);
        if (f.hid || f.off) covered.push(f.t);
      }
      const skipText = await page.textContent("a.skip");
      say(first === skipText.trim().slice(0, 14), `${tag} 폭 ${w}, 키보드: 맨 처음 닿는 것이 '${skipText}' (${first})`);
      say(seen.size === want, `${tag} 폭 ${w}, 키보드: Tab 만으로 누를 수 있는 곳 ${want}곳에 모두 닿음 (${seen.size})`);
      say(noRing.length === 0, `${tag} 폭 ${w}, 키보드: 닿은 곳마다 초점 표시가 있고 바탕과의 대비가 3 을 넘음 ${noRing.slice(0, 4).join(" | ")}`);
      say(covered.length === 0, `${tag} 폭 ${w}, 키보드: 초점이 아래 띠에 가리거나 화면 밖에 있지 않음 ${covered.slice(0, 5).join(" | ")}`);
      if (w === 390) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.focus(".menu-btn"); await page.keyboard.press("Enter");
        const opened = await page.evaluate(() => !document.getElementById("panel").hidden && document.querySelector(".menu-btn").getAttribute("aria-expanded") === "true");
        const quickHidden = await page.evaluate(() => getComputedStyle(document.querySelector(".quick-nav")).display === "none");
        const r = await page.evaluate(basic);
        await page.keyboard.press("Tab");
        const inPanel = await page.evaluate(() => !!document.activeElement.closest("#panel"));
        say(opened && inPanel && quickHidden, `${tag} 폭 390, 키보드: 메뉴 단추를 Enter 로 펼치면 옷 칸 줄이 숨고 다음 Tab 이 메뉴 안으로 들어감 (${opened}, ${inPanel}, ${quickHidden})`);
        say(r.small.length === 0 && r.scroll <= 0, `${tag} 폭 390: 펼친 메뉴에 작은 단추와 가로 스크롤 없음 ${JSON.stringify(r.small.slice(0, 3))}`);
        if (SHOTS && url === "/" && build.sample) await page.screenshot({ path: "docs/화면/홈_390_본보기값_메뉴펼침.jpg", type: "jpeg", quality: 78 });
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

  // 6. 옷 목록의 걸러 보기: 스크립트가 직접 눌러 본다. 보이는 벌 수는 카드에 적힌 값으로 따로 센 수와 견준다.
  // 5-1. 안내 화면: 바로 가기가 닿는 칸이 있는지, 없어야 할 페이지가 없는지
  for (const url of build.pages.filter((u) => GUIDE.test(u))) {
    const { page } = await open(url, 390, 844);
    const g = await page.evaluate(() => ({
      dead: [...document.querySelectorAll('main a[href^="#"]')].filter((a) => !document.getElementById(a.getAttribute("href").slice(1))).map((a) => a.getAttribute("href")),
      toc: document.querySelectorAll(".toc a").length, secs: document.querySelectorAll(".gsec").length,
      emptySec: [...document.querySelectorAll(".gsec")].filter((s) => s.children.length < 2).map((s) => s.id),
      dupIds: [...document.querySelectorAll("[id]")].map((e) => e.id).filter((id, i, a) => a.indexOf(id) !== i),
    }));
    say(g.dead.length === 0 && g.dupIds.length === 0, `[${build.name} ${url}] 화면 안 바로 가기가 모두 있는 칸에 닿고 겹치는 id 가 없음 ${g.dead.join(" ")} ${g.dupIds.join(" ")}`);
    say(g.secs > 0 && g.emptySec.length === 0 && (g.toc === 0 || g.toc === g.secs), `[${build.name} ${url}] 칸마다 제목 말고도 글이 있고 바로 가기 수가 칸 수와 같음 (칸 ${g.secs}, 바로 가기 ${g.toc}) ${g.emptySec.join(" ")}`);
    if (url === "/rental/") {
      await page.click(".toc a >> nth=-1");
      const hit = await page.evaluate(() => { const id = location.hash.slice(1); const b = document.getElementById(id).getBoundingClientRect(); return b.top >= -2 && b.top < innerHeight; });
      say(hit, `[${build.name} ${url}] 바로 가기를 누르면 그 칸이 화면에 옴`);
    }
    await page.close();
  }
  for (const url of build.none) {
    const res = await fetch(base + url);
    say(res.status === 404, `[${build.name} ${url}] 값이 없어 서지 않는 페이지는 만들어지지 않음 (${res.status})`);
  }
  // 신청서(본보기 빌드에서만 선다): 처음부터 끝까지 직접 눌러 본다. 신청 받는 주소가 없을 때(복사해 보내기), 있을 때(성공과 실패)를 다 본다.
  if (build.pages.includes("/apply/")) {
    const AXE = (page) => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
    const fillForm = async (page) => {
      await page.click("[data-add]");
      await page.selectOption(".item:nth-child(2) [data-f=product]", "a01");
      await page.fill(".item:nth-child(1) [data-f=height]", "78");
      await page.fill(".item:nth-child(1) [data-f=weight]", "10.5");
      await page.fill(".item:nth-child(2) [data-f=foot]", "130");
      await page.fill("#af-date", "2099-01-23");
      await page.check("input[name=method][value=parcel]");
      await page.fill("#af-address", "본보기 주소 1, 101동 1001호");
      await page.fill("#af-name", "본보기 보호자");
      await page.fill("#af-phone", "010-0000-0000");
    };
    for (const w of [390, 1440]) {
      const tag = `[${build.name} /apply/ 신청 폭 ${w}]`;
      const { page, failed } = await open("/apply/?item=d08&size=a", w, 844);
      const pre = await page.evaluate(() => ({ p: document.querySelector("[data-f=product]").value, s: document.querySelector("[data-f=size]").value }));
      say(pre.p === "d08" && pre.s === "a", `${tag}: 상세에서 넘어온 옷과 호수가 골라져 있음 (${pre.p}, ${pre.s})`);
      await page.click("form.af button[type=submit]");
      const e1 = await page.evaluate(() => ({ sum: !document.querySelector(".af-sum").hidden, errs: [...document.querySelectorAll("form.af .err")].filter((e) => !e.hidden).length, focus: document.activeElement.getAttribute("aria-invalid") }));
      say(e1.sum && e1.errs === 6 && e1.focus === "true", `${tag}: 빈 채로 넘기면 틀린 칸마다 글이 나오고 첫 칸으로 초점이 감 (글 ${e1.errs}곳)`);
      let r = await page.evaluate(basic), axe = await AXE(page);
      say(r.scroll <= 0 && r.over.length === 0 && r.out.length === 0 && r.small.length === 0 && axe.violations.length === 0, `${tag}: 틀린 칸이 표시된 화면에 가로 스크롤, 넘친 글자, 작은 단추, 접근성 걸린 것 없음 ${JSON.stringify(r.small.slice(0, 3))} ${r.over.join(" | ")} ${axe.violations.map((v) => v.id).join(", ")}`);
      await page.fill("#af-date", "2000-01-01");
      await page.click("form.af button[type=submit]");
      say((await page.textContent("#af-date-err")).includes("지난"), `${tag}: 지난 날짜를 고르면 다시 고르라고 알림`);
      await fillForm(page);
      say(await page.isVisible("[data-rush]") === false, `${tag}: 행사일이 멀면 '얼마 남지 않았어요' 안내가 없음`);
      await page.click("form.af button[type=submit]");
      const review = await page.textContent("[data-review]");
      say(await page.isVisible('[data-step="confirm"]') && review.includes("본보기 보호자") && review.includes("130mm") && review.includes("2099년 1월 23일"), `${tag}: 확인 걸음에 적은 것이 보임`);
      say((await page.getAttribute("[data-flow] li:nth-child(2)", "aria-current")) === "step", `${tag}: 걸음 표시가 '확인'으로 바뀜`);
      r = await page.evaluate(basic); axe = await AXE(page);
      say(r.scroll <= 0 && r.over.length === 0 && r.out.length === 0 && r.small.length === 0 && axe.violations.length === 0, `${tag}: 확인 걸음에 가로 스크롤, 넘친 글자, 작은 단추, 접근성 걸린 것 없음 ${JSON.stringify(r.small.slice(0, 3))} ${r.over.join(" | ")} ${r.out.join(" | ")} ${axe.violations.map((v) => v.id).join(", ")}`);
      if (SHOTS) await page.screenshot({ path: `docs/화면/신청_apply_${w}_본보기값_확인걸음.jpg`, type: "jpeg", quality: 78, fullPage: true });
      await page.goBack();
      say(await page.isVisible("form.af") && (await page.inputValue("#af-name")) === "본보기 보호자" && (await page.locator(".item").count()) === 2, `${tag}: 뒤로 가도 적은 것이 남아 있음`);
      await page.reload({ waitUntil: "networkidle" });
      say((await page.inputValue("#af-name")) === "본보기 보호자" && (await page.inputValue(".item:nth-child(2) [data-f=foot]")) === "130", `${tag}: 새로 고쳐도 적은 것이 남아 있음`);
      await page.click("form.af button[type=submit]");
      await page.click("[data-send]");
      say(await page.isVisible("#af-check-err") && await page.isVisible('[data-step="confirm"]'), `${tag}: 확인 칸을 누르지 않으면 넘어가지 않고 알림`);
      await page.check("#af-check");
      await page.click("[data-send]");
      const text = await page.inputValue("#af-text");
      const no = (text.match(/F\d{6}-[2-9A-Z]{4}/) || [""])[0];
      say(await page.isVisible('[data-step="copy"]') && !!no && text.includes("본보기 보호자") && text.includes("010-0000-0000") && text.includes("발 길이 130mm") && !/[{}]/.test(text), `${tag}: 신청 받는 주소가 없으면 보낼 글이 만들어짐 (신청 번호 ${no})`);
      r = await page.evaluate(basic); axe = await AXE(page);
      say(r.scroll <= 0 && r.over.length === 0 && r.out.length === 0 && r.small.length === 0 && axe.violations.length === 0, `${tag}: 보낼 글 화면에 가로 스크롤, 넘친 글자, 작은 단추, 접근성 걸린 것 없음 ${JSON.stringify(r.small.slice(0, 3))} ${r.over.join(" | ")} ${r.out.join(" | ")} ${axe.violations.map((v) => v.id).join(", ")}`);
      if (SHOTS) await page.screenshot({ path: `docs/화면/신청_apply_${w}_본보기값_보낼글.jpg`, type: "jpeg", quality: 78, fullPage: true });
      say(failed.length === 0, `${tag}: 스크립트 오류 없음 ${failed.slice(0, 2).join(" | ")}`);
      await page.close();

      // 신청 받는 주소가 있을 때: 페이지에 든 설정의 주소만 가짜 주소로 바꿔서 본다(진짜로 나가는 요청은 없다)
      for (const ok of [true, false]) {
        const context = await browser.newContext({ viewport: { width: w, height: 844 } });
        const p2 = await context.newPage();
        let got = null;
        await p2.route(/\/apply\/(\?.*)?$/, async (route) => { const res = await route.fetch(); await route.fulfill({ response: res, body: (await res.text()).replace('"endpoint":""', '"endpoint":"https://reserve.invalid/in"') }); });
        // 받는 쪽은 진짜 코드(apps-script/reserve-intake.gs)를 가짜 구글에 붙여 돌린다. 신청서가 보낸 것이 그대로 장부의 줄이 되는지 본다.
        // 검사는 사람보다 빨리 적어서, '연 지 5초 안에 온 것은 버림'에 걸리지 않게 연 때만 1분 앞으로 당긴다.
        const gas = fakeWorld({ props: { SHEET_ID: "sheet-1", NOTIFY_EMAIL: "a@example.com" }, now: Date.now() });
        await p2.route("https://reserve.invalid/**", (route) => { const sent = route.request().postData(); got = JSON.parse(sent); return ok ? route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(gas.post({ ...got, openedAt: new Date(Date.now() - 60000).toISOString() })) }) : route.abort(); });
        await p2.goto(base + "/apply/?item=d08", { waitUntil: "networkidle" });
        await fillForm(p2);
        await p2.click("form.af button[type=submit]");
        await p2.check("#af-check");
        await p2.click("[data-send]");
        if (ok) {
          await p2.waitForURL("**/apply/done/**");
          const shown = await p2.textContent("[data-done-no] b");
          const keys = got ? Object.keys(got).sort().join(",") : "";
          say(got && got.type === "apply" && got.no === shown && got.phone === "01000000000" && got.items.length === 2 && got.docs.privacy && got.docs.rental && !("childName" in got) && !("birth" in got), `${tag}: 보내기에 성공하면 '신청을 받았어요'로 가고 신청 번호가 보임 (${shown}. 보낸 칸: ${keys})`);
          const led = gas.table("신청");
          say(led.length === 2 && led.every((x) => x["신청 번호"] === shown && x["상태"] === "신청" && x["보호자 이름"] === "본보기 보호자" && x["휴대폰"] === "01000000000" && /^=DATE\(\d{4},\d{1,2},\d{1,2}\)$/.test(x["행사일"]) && x["처리방침 시행일"] && x["대여 약관 시행일"] && x["옷"] && x["옷 번호"]) && led[1]["발 길이"] === "130" && gas.mails.length === 1 && gas.mails[0].subject.includes(shown), `${tag}: 신청서가 보낸 것을 받는 쪽 코드가 받아 장부에 옷마다 한 줄을 적고 알림을 보냄 (${led.length}줄. ${led.map((x) => [x["옷"], x["색"], x["호수"], x["받는 방법"]].join("/")).join(", ")})`);
          say((await p2.getAttribute('a[href*="#request"]', "href")).includes("no=" + shown), `${tag}: '취소하거나 바꾸려면'이 신청 번호를 실어 감`);
          say((await p2.evaluate(() => sessionStorage.getItem("formal-apply"))) === null, `${tag}: 보낸 뒤에는 브라우저에 적어 둔 것이 지워짐`);
        } else {
          await p2.waitForSelector('[data-step="copy"]:not([hidden])');
          const title = await p2.textContent("[data-copy-title]");
          say(title.includes("못했") && (await p2.inputValue("#af-text")).includes("본보기 보호자"), `${tag}: 보내기에 실패하면 적은 것이 사라지지 않고 보낼 글이 나옴 (${title})`);
        }
        await context.close();
      }
    }
    // 행사일이 가까울 때의 안내, 옷 빼기, 취소와 바꾸기 칸
    {
      const tag = `[${build.name} /apply/ 그 밖]`;
      const { page } = await open("/apply/", 390, 844);
      const soon = await page.evaluate(() => { const d = new Date(Date.now() + 2 * 86400000); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); });
      await page.fill("#af-date", soon);
      await page.dispatchEvent("#af-date", "change");
      say(await page.isVisible("[data-rush]"), `${tag}: 행사일이 가까우면 전화와 카카오톡 안내가 나옴`);
      for (let i = 0; i < 3; i++) await page.click("[data-add]");
      say((await page.locator(".item").count()) === 4 && !(await page.isVisible("[data-add]")), `${tag}: 옷은 네 칸까지 더할 수 있고 다 차면 단추가 숨음`);
      await page.click(".item:nth-child(2) [data-remove]");
      const heads = await page.locator(".item-h").allTextContents();
      say(heads.length === 3 && heads[2].includes("3") && await page.isVisible("[data-add]"), `${tag}: 옷 칸을 빼면 번호가 다시 매겨짐 (${heads.join(", ")})`);
      await page.close();
      const tag2 = `[${build.name} /rental/after/ 취소와 바꾸기]`;
      const a = await open("/rental/after/?no=F990101-AB2C", 390, 844);
      say((await a.page.inputValue("#rq-no")) === "F990101-AB2C", `${tag2}: 주소에 실려 온 신청 번호가 적혀 있음`);
      await a.page.click(".rq button[type=submit]");
      say((await a.page.locator(".rq .err:not([hidden])").count()) === 2, `${tag2}: 빈 칸을 알림`);
      await a.page.fill("#rq-last4", "0000");
      await a.page.check("input[name=what][value=change]");
      await a.page.fill("#rq-detail", "본보기로 적은 바꿀 내용");
      await a.page.click(".rq button[type=submit]");
      const t = await a.page.inputValue("#rq-text");
      const r = await a.page.evaluate(basic), axe = await AXE(a.page);
      say(t.includes("F990101-AB2C") && t.includes("0000") && t.includes("바꿀 내용"), `${tag2}: 보낼 글이 만들어짐`);
      say(r.scroll <= 0 && r.over.length === 0 && r.small.length === 0 && axe.violations.length === 0, `${tag2}: 가로 스크롤, 넘친 글자, 작은 단추, 접근성 걸린 것 없음 ${JSON.stringify(r.small.slice(0, 3))} ${axe.violations.map((v) => v.id).join(", ")}`);
      say(a.failed.length === 0, `${tag2}: 스크립트 오류 없음 ${a.failed.join(" | ")}`);
      await a.page.close();
      // 신청 받는 주소가 있을 때의 취소 요청: 받는 쪽의 진짜 코드가 받아 '요청' 장에 적는지
      {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const p3 = await context.newPage();
        const gas = fakeWorld({ props: { SHEET_ID: "sheet-1", NOTIFY_EMAIL: "a@example.com" }, now: Date.now() });
        await p3.route(/\/rental\/after\/(\?.*)?$/, async (route) => { const res = await route.fetch(); await route.fulfill({ response: res, body: (await res.text()).replace('"endpoint":""', '"endpoint":"https://reserve.invalid/in"') }); });
        await p3.route("https://reserve.invalid/**", (route) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(gas.post(JSON.parse(route.request().postData()))) }));
        await p3.goto(base + "/rental/after/?no=F990101-AB2C", { waitUntil: "networkidle" });
        await p3.fill("#rq-last4", "0000");
        await p3.check("input[name=what][value=cancel]");
        await p3.click(".rq button[type=submit]");
        await p3.waitForFunction(() => { const el = document.querySelector(".rq [role=status]"); return !!el && /\S/.test(el.textContent) && !document.querySelector(".rq button[type=submit][disabled]"); }, null, { timeout: 5000 }).catch(() => {});
        const q = gas.table("요청");
        say(q.length === 1 && q[0]["무엇"] === "취소" && q[0]["신청 번호"] === "F990101-AB2C" && q[0]["휴대폰 뒤 네 자리"] === "0000" && q[0]["장부와 견줌"] === "장부에 없는 번호" && gas.mails.length === 1, `${tag2}: 신청 받는 주소가 있으면 취소 요청을 받는 쪽 코드가 받아 '요청' 장에 적음 (${JSON.stringify(q[0] || null)})`);
        say(!(await p3.isVisible("#rq-text").catch(() => false)), `${tag2}: 보내기에 성공하면 '복사해 보내기'로 가지 않음`);
        await context.close();
      }
    }
  }
  if (!build.sample) {
    const { page } = await open("/", 390, 844);
    const links = await page.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")));
    say(!links.some((h) => /^\/(store|size|about|terms|rental-terms|privacy|apply)\//.test(h)), `[${build.name} /] 아직 없는 페이지로 가는 메뉴가 없음`);
    await page.close();
  }

  for (const url of build.pages.filter((u) => !u.startsWith("/p/") && u !== "/" && u !== "/404.html" && !GUIDE.test(u))) {
    const tag = `[${build.name} ${url} 걸러 보기]`;
    for (const w of [390, 1440]) {
      const { page, failed } = await open(url, w, w < 800 ? 844 : 900);
      const info = await page.evaluate(() => ({ groups: [...document.querySelectorAll(".fgroup")].map((g) => ({ k: g.dataset.group, vs: [...g.querySelectorAll(".fbtn")].map((b) => b.dataset.v) })), cards: document.querySelectorAll(".list-cards > li").length }));
      const shownCount = () => page.evaluate(() => [...document.querySelectorAll(".list-cards > li")].filter((li) => !li.hidden && li.getBoundingClientRect().height > 0).length);
      const countText = () => page.textContent(".count").catch(() => "");
      if (!info.groups.length) { say((await shownCount()) === info.cards && !(await page.$(".filter")), `${tag} 폭 ${w}: 고를 값이 없는 화면에는 걸러 보기가 없고 옷 ${info.cards}벌이 다 보임`); await page.close(); continue; }
      say(info.groups.every((g) => g.vs.length > 1), `${tag} 폭 ${w}: 묶음마다 고를 값이 둘 넘게 있음 (${info.groups.map((g) => g.k + " " + g.vs.length).join(", ")})`);
      say((await shownCount()) === info.cards && (await countText()).includes(String(info.cards)), `${tag} 폭 ${w}: 처음에는 옷 ${info.cards}벌이 다 보이고 벌 수가 적힘 (${await countText()})`);
      // 묶음마다 첫 값을 차례로 고른다
      const picked = {};
      let okCount = true, okUrl = true;
      for (const g of info.groups) {
        const btn = page.locator(`.fgroup[data-group="${g.k}"] .fbtn[data-v="${g.vs[0]}"]`);
        if (!(await btn.isVisible())) await page.click(".fmore-btn");
        await btn.click();
        picked[g.k] = g.vs[0];
        const expect = await page.evaluate((p) => [...document.querySelectorAll(".list-cards > li")].filter((li) => Object.entries(p).every(([k, v]) => (li.getAttribute("data-" + k) || "").split(" ").includes(v))).length, picked);
        const got = await shownCount();
        if (got !== expect || !(await countText()).includes(String(expect))) okCount = false;
        const q = new URL(page.url()).searchParams;
        if (!Object.entries(picked).every(([k, v]) => q.get(k) === v)) okUrl = false;
        const emptyShown = await page.evaluate(() => !document.querySelector(".empty").hidden);
        if (emptyShown !== (expect === 0)) okCount = false;
      }
      const chips = await page.locator(".chip").count();
      say(okCount, `${tag} 폭 ${w}: 조건을 하나씩 더할 때마다 보이는 벌 수가 카드의 값으로 센 수와 같고, 0벌이면 안내가 나옴`);
      say(okUrl, `${tag} 폭 ${w}: 고른 조건이 주소의 물음표 뒤에 적힘 (${new URL(page.url()).search})`);
      say(chips === info.groups.length, `${tag} 폭 ${w}: 고른 조건마다 딱지가 있음 (${chips})`);
      const r = await page.evaluate(basic);
      say(r.scroll <= 0 && r.small.length === 0 && r.out.length === 0, `${tag} 폭 ${w}: 걸러 본 화면에 가로 스크롤, 작은 단추, 화면 밖으로 나간 것 없음 ${JSON.stringify(r.small.slice(0, 3))} ${r.out.join(" | ")}`);
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
      say(axe.violations.length === 0, `${tag} 폭 ${w}: 걸러 본 화면의 접근성(axe) ${axe.violations.map((v) => v.id + "(" + v.nodes.length + ")").join(", ")}`);
      if (SHOTS && w === 390) await page.screenshot({ path: `docs/화면/${shotName(url)}_390_${build.sample ? "본보기값" : "지금"}_걸러본모습.jpg`, type: "jpeg", quality: 78, fullPage: true });
      // 조건이 적힌 주소로 바로 열기
      const deep = page.url();
      const before = await shownCount();
      const p2 = await open(new URL(deep).pathname + new URL(deep).search, w, 844);
      const again = await p2.page.evaluate(() => [...document.querySelectorAll(".list-cards > li")].filter((li) => !li.hidden).length);
      const pressed = await p2.page.locator('.fbtn[aria-pressed="true"]').count();
      say(again === before && pressed === info.groups.length, `${tag} 폭 ${w}: 조건이 적힌 주소로 바로 열어도 걸러진 채로 열림 (${again}벌, 누른 단추 ${pressed})`);
      await p2.page.close();
      // 딱지 하나 지우기, 모두 지우기
      await page.locator(".chip").first().click();
      say((await page.locator(".chip").count()) === info.groups.length - 1, `${tag} 폭 ${w}: 딱지를 누르면 그 조건만 지워짐`);
      if (info.groups.length > 1) await page.click(".picked .clear");
      say((await shownCount()) === info.cards && new URL(page.url()).search === "", `${tag} 폭 ${w}: 조건을 모두 지우면 옷이 다 보이고 주소의 물음표 뒤가 비워짐`);
      // 맞는 옷이 없을 때: 서로 맞지 않는 조건 짝을 찾아 눌러 본다(있을 때만)
      const none = await page.evaluate(() => {
        const lis = [...document.querySelectorAll(".list-cards > li")], gs = [...document.querySelectorAll(".fgroup")];
        for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) for (const a of gs[i].querySelectorAll(".fbtn")) for (const b of gs[j].querySelectorAll(".fbtn")) {
          const has = (li, g, v) => (li.getAttribute("data-" + g.dataset.group) || "").split(" ").includes(v.dataset.v);
          if (!lis.some((li) => has(li, gs[i], a) && has(li, gs[j], b))) return [[gs[i].dataset.group, a.dataset.v], [gs[j].dataset.group, b.dataset.v]];
        }
        return null;
      });
      if (none) {
        for (const [k, v] of none) { const b = page.locator(`.fgroup[data-group="${k}"] .fbtn[data-v="${v}"]`); if (!(await b.isVisible())) await page.click(".fmore-btn"); await b.click(); }
        const e = await page.evaluate(() => ({ empty: !document.querySelector(".empty").hidden, list: document.querySelector(".list-cards").hidden }));
        const r2 = await page.evaluate(basic);
        say(e.empty && e.list && r2.small.length === 0 && r2.scroll <= 0, `${tag} 폭 ${w}: 맞는 옷이 없으면 빈 화면 대신 안내와 '조건 모두 지우기'가 나옴`);
        if (SHOTS && w === 390) await page.screenshot({ path: `docs/화면/${shotName(url)}_390_${build.sample ? "본보기값" : "지금"}_맞는옷없음.jpg`, type: "jpeg", quality: 78 });
        await page.click(".empty .clear-all");
        say((await shownCount()) === info.cards, `${tag} 폭 ${w}: 안내의 '조건 모두 지우기'로 옷이 다시 다 보임`);
      }
      say(failed.length === 0, `${tag} 폭 ${w}: 누르는 동안 스크립트 오류 없음 ${failed.slice(0, 2).join(" | ")}`);
      await page.close();
    }
  }

  // 7. 옷 상세: 사진 넘기기, 크게 보기, 호수 고르기, 붙어 따라오는 단추, 값이 없는 칸이 빠졌는지
  for (const url of build.pages.filter((u) => u.startsWith("/p/"))) {
    const tag = `[${build.name} ${url} 상세]`;
    for (const w of [390, 1440]) {
      const { page, failed } = await open(url, w, w < 800 ? 844 : 900);
      const d = await page.evaluate(() => ({
        shots: document.querySelectorAll(".shot-list > li").length,
        on: [...document.querySelectorAll(".shot-list > li")].filter((li) => li.getBoundingClientRect().height > 0).length,
        thumbs: document.querySelectorAll(".thumbs button").length, nav: document.querySelectorAll(".shot-nav").length,
        zoom: !!document.querySelector(".zoom-btn"), sizes: document.querySelectorAll(".sbtn").length,
        rent: document.querySelectorAll("a.rent").length, buy: [...document.querySelectorAll("a.buy")].map((a) => a.getAttribute("href")), buyNote: (document.querySelector(".buy-note") || {}).textContent || "", firstCta: ((document.querySelector(".cta a.btn") || {}).className || ""), buybar: !!document.querySelector(".buybar"),
        emptyRows: [...document.querySelectorAll(".spec dd, .pd-price .row span, .pd-sec p, .pd-sec li, .model, .tone, .sum")].filter((el) => !el.textContent.trim()).length,
      }));
      say(d.on === 1, `${tag} 폭 ${w}: 사진이 한 장씩 보임 (${d.on} / ${d.shots})`);
      say(d.shots > 1 ? d.thumbs === d.shots && d.nav === 2 : d.thumbs === 0 && d.nav === 0, `${tag} 폭 ${w}: 사진이 한 장뿐이면 넘기는 단추와 작은 사진이 없고, 여러 장이면 다 있음`);
      say(d.emptyRows === 0, `${tag} 폭 ${w}: 값이 없는 줄이 화면에 없음 (${d.emptyRows})`);
      if (d.shots > 1) {
        await page.click(".shot-nav.next");
        const a = await page.evaluate(() => ({ idx: [...document.querySelectorAll(".shot-list > li")].findIndex((li) => li.classList.contains("on")), now: document.querySelector(".now").textContent, cur: [...document.querySelectorAll(".thumbs button")].findIndex((b) => b.getAttribute("aria-current") === "true") }));
        await page.click(".shot-nav.prev"); await page.click(".shot-nav.prev");
        const b = await page.evaluate(() => [...document.querySelectorAll(".shot-list > li")].findIndex((li) => li.classList.contains("on")));
        await page.locator(".thumbs button").nth(1).click();
        const c = await page.evaluate(() => [...document.querySelectorAll(".shot-list > li")].findIndex((li) => li.classList.contains("on")));
        say(a.idx === 1 && a.now === "2" && a.cur === 1 && b === d.shots - 1 && c === 1, `${tag} 폭 ${w}: 다음, 앞, 작은 사진으로 사진이 바뀌고 '2 / ${d.shots}' 숫자와 작은 사진 표시가 따라감`);
        await page.waitForFunction(() => { const i = document.querySelector(".shot-list > li.on img"); return i.complete; }, null, { timeout: 5000 }).catch(() => {});
        const shotOk = await page.evaluate(() => { const i = document.querySelector(".shot-list > li.on img"); return i.complete && i.naturalWidth > 0; });
        say(shotOk, `${tag} 폭 ${w}: 넘긴 사진이 깨지지 않음`);
      }
      if (d.zoom) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.click(".zoom-btn");
        await page.waitForFunction(() => { const i = document.querySelector(".zoom img"); return i.complete && i.naturalWidth > 0; });
        const z = await page.evaluate(() => ({ open: document.querySelector(".zoom").open, wide: document.querySelector(".zoom img").naturalWidth, focus: !!document.activeElement.closest(".zoom") }));
        await page.click(".zoom img");
        const big = await page.evaluate(() => document.querySelector(".zoom img").classList.contains("big"));
        await page.keyboard.press("Escape");
        const closed = await page.evaluate(() => !document.querySelector(".zoom").open);
        say(z.open && z.wide >= 1500 && z.focus && big && closed, `${tag} 폭 ${w}: 크게 보기가 큰 사진(가로 ${z.wide})으로 열리고, 누르면 두 배, Esc 로 닫힘`);
      }
      if (d.sizes) {
        const s = await page.evaluate(() => [...document.querySelectorAll(".sbtn")].map((b) => ({ v: b.dataset.v, rent: b.dataset.rent, off: b.getAttribute("aria-disabled") === "true" })));
        const okSize = s.find((x) => !x.off && x.rent === "1");
        if (okSize && d.rent) {
          await page.click(`.sbtn[data-v="${okSize.v}"]`);
          const hrefs = await page.evaluate(() => [...document.querySelectorAll("a.rent")].map((a) => a.getAttribute("href")));
          say(hrefs.length > 0 && hrefs.every((h) => h.includes("size=" + okSize.v) && h.includes("item=")), `${tag} 폭 ${w}: 고른 호수가 신청 주소에 적힘 (${hrefs[0]})`);
        }
        const buyOnly = s.find((x) => !x.off && x.rent === "0");
        if (buyOnly && d.rent) {
          await page.click(`.sbtn[data-v="${buyOnly.v}"]`);
          const st = await page.evaluate(() => ({ hidden: [...document.querySelectorAll("a.rent")].every((a) => a.hidden), note: document.querySelector(".size-note").textContent }));
          say(st.hidden && st.note.length > 0, `${tag} 폭 ${w}: 대여가 안 되는 호수를 고르면 신청 단추가 빠지고 까닭이 글자로 나옴 (${st.note})`);
          await page.click(`.sbtn[data-v="${buyOnly.v}"]`);
        }
        const off = s.find((x) => x.off);
        if (off) {
          await page.click(`.sbtn[data-v="${off.v}"]`, { force: true });
          const st = await page.evaluate((v) => ({ pressed: document.querySelector(`.sbtn[data-v="${v}"]`).getAttribute("aria-pressed"), note: document.querySelector(".size-note").textContent }), off.v);
          say(st.pressed === "false" && st.note.length > 0, `${tag} 폭 ${w}: 없는 호수는 골라지지 않고 까닭이 나옴 (${st.note})`);
        }
      }
      if (d.buy.length) {
        // 눌러서 카페24 로 가 보지는 않는다(다른 곳 사이트에 시험으로 들어가지 않음). 주소의 꼴과 안내 글, 단추의 차례만 본다
        const okHref = d.buy.every((h) => /^https:\/\/codiup027\.cafe24\.com\/product\/detail\.html\?product_no=\d+$/.test(h));
        say(okHref && d.buyNote.includes("codiup027.cafe24.com") && d.buyNote.includes("카페24"), `${tag} 폭 ${w}: '구매하기'가 코디업 카페24 의 상품 주소로 가고, 그 위에 결제 화면이 바뀐다는 한 줄이 있음 (${d.buy[0]})`);
        say(d.rent ? /\brent\b/.test(d.firstCta) : /\bbuy\b/.test(d.firstCta) && !/\bline\b/.test(d.firstCta), `${tag} 폭 ${w}: 대여도 되면 '대여 예약 신청'이 먼저, 구매만 되면 '구매하기'가 큰 단추 (${d.firstCta})`);
        const s = await page.evaluate(() => [...document.querySelectorAll(".sbtn")].map((b) => ({ v: b.dataset.v, buy: b.dataset.buy, off: b.getAttribute("aria-disabled") === "true" })));
        const rentOnly = s.find((x) => !x.off && x.buy === "0");
        if (rentOnly) {
          await page.click(`.sbtn[data-v="${rentOnly.v}"]`);
          const st = await page.evaluate(() => ({ hidden: [...document.querySelectorAll("a.buy, .buy-note")].every((a) => a.hidden), note: document.querySelector(".size-note").textContent }));
          await page.click(`.sbtn[data-v="${rentOnly.v}"]`);
          const back = await page.evaluate(() => [...document.querySelectorAll("a.buy, .buy-note")].every((a) => !a.hidden));
          say(st.hidden && st.note.length > 0 && back, `${tag} 폭 ${w}: 구매가 안 되는 호수를 고르면 '구매하기'가 빠지고 까닭이 나오며, 풀면 돌아옴 (${st.note})`);
        }
      }
      if (d.buybar) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(150);
        const top = await page.evaluate(() => { const b = document.querySelector(".buybar"); return { vis: !b.hidden && getComputedStyle(b).display !== "none", ctaIn: document.querySelector(".cta").getBoundingClientRect().top < innerHeight }; });
        await page.evaluate(() => document.querySelector(".cta").scrollIntoView({ block: "center" }));
        await page.waitForTimeout(150);
        const mid = await page.evaluate(() => { const b = document.querySelector(".buybar"); return !b.hidden && getComputedStyle(b).display !== "none"; });
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await page.waitForTimeout(150);
        const end = await page.evaluate(() => { const b = document.querySelector(".buybar"); const vis = !b.hidden && getComputedStyle(b).display !== "none"; const last = document.querySelector(".foot .wrap").lastElementChild.getBoundingClientRect(); return { vis, covered: vis && last.bottom > b.getBoundingClientRect().top + 1 }; });
        if (w < 960) say(top.vis === !top.ctaIn && !mid && end.vis && !end.covered, `${tag} 폭 ${w}: 본문의 단추가 화면 밖일 때만 신청 단추가 아래에 붙고, 맨 아래 글을 가리지 않음 (${top.vis}, ${mid}, ${end.vis}, ${end.covered})`);
        else say(!top.vis && !end.vis, `${tag} 폭 ${w}: 넓은 화면에는 붙어 따라오는 단추가 없음`);
      }
      say(failed.length === 0, `${tag} 폭 ${w}: 누르는 동안 스크립트 오류나 못 받은 파일 없음 ${failed.slice(0, 2).join(" | ")}`);
      await page.close();
    }
  }

  // 8. 스크립트가 꺼져 있어도 옷과 사진이 다 보이는지
  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    const page = await context.newPage();
    const listUrl = build.pages.find((u) => u === "/dress/"), pdUrl = build.pages.find((u) => u.startsWith("/p/"));
    await page.goto(base + listUrl);
    const cards = await page.locator(".list-cards > li:visible").count();
    const filterShown = await page.locator(".filter").isVisible().catch(() => false);
    await page.goto(base + pdUrl);
    const shots = await page.locator(".shot-list > li:visible").count();
    const total = await page.locator(".shot-list > li").count();
    const jsOnly = await page.locator("[data-js]:visible").count();
    say(cards > 0 && !filterShown && shots === total && jsOnly === 0, `[${build.name}] 스크립트가 꺼져 있어도 옷 ${cards}벌과 사진 ${shots}장이 다 보이고, 눌러도 안 되는 단추는 숨음 (${filterShown}, ${jsOnly})`);
    await context.close();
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
