// 빌드 결과(_site)의 글자와 링크 검사. 화면을 열지 않고 파일만 읽는다. 규칙은 docs/설계/전체설계.md 4-4 와 검색준비.md 10번.
// 실패하면 종료 코드 1. 쓰는 법: npm run check   (다른 폴더를 보려면 node scripts/check-site.mjs _site_sample --sample)
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import sharp from "sharp";

const args = process.argv.slice(2);
const ROOT = args.find((a) => !a.startsWith("--")) || "_site";
const SAMPLE = args.includes("--sample"); // 본보기 빌드는 없는 페이지로 가는 메뉴와 가짜 값이 들어 있어 링크와 본보기 낱말을 보지 않는다
const errors = [];
const notes = [];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
if (!existsSync(ROOT)) {
  console.error(`${ROOT} 폴더가 없어요. 먼저 npm run build 를 실행하세요.`);
  process.exit(1);
}
const site = JSON.parse(readFileSync("src/_data/site.json", "utf8"));
// 본보기 빌드는 '검색을 연 뒤'의 모습이다(sample.json 의 site.indexable). 여는 날에 한 줄로 바뀌는 것들(대표 주소, og:url, 사이트맵, 소유 확인 값)을 미리 본다.
if (SAMPLE) {
  const smp = JSON.parse(readFileSync("src/_data/sample.json", "utf8")).site || {};
  if ("indexable" in smp) site.indexable = smp.indexable;
  if (smp.verification) site.verification = smp.verification;
}
const canonPages = new Set(); // 대표 주소가 적힌 페이지(사이트맵과 맞대어 본다)
const files = walk(ROOT);
const htmlFiles = files.filter((f) => f.endsWith(".html"));
const pages = new Map(htmlFiles.map((f) => [f, readFileSync(f, "utf8")]));
const len = (s) => [...s].length;

// '국내 제작' 딱지(<span class="made">)는 직접 제작이고 제조국이 대한민국인 옷의 상세에만 틀이 저절로 붙인다. 그 자리만 빼고 본다.
const strip = (html) =>
  html.replace(/<span class="made">[^<]*<\/span>/g, " ").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ");

function resolve(urlPath) {
  const clean = decodeURIComponent(urlPath);
  const candidates = [join(ROOT, clean), join(ROOT, clean, "index.html")];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) || null;
}

// 화면 글자와 대체 글에 있으면 안 되는 것
const RULES = [
  [/[·・‧ㆍ•･∙]/, "가운뎃점"],
  [/\[[^\]\n<>]{1,60}\]|\{[^}\n<>]{1,60}\}/, "채우지 않은 자리"],
  [/lorem ipsum|TODO|FIXME|확인 필요|자리표시자|준비 중(?!인 옷이에요)/i, "남은 임시 글"],
  [/undefined|\[object Object\]|NaN|\bnull\b/, "빈 값이 그대로 찍힘"],
  // 회사가 다르다. 휴먼3D(마미키즈, 스쿨코러스)의 이름, 연락처, 번호, 주소가 섞이면 안 된다. 가족이 넣기로 한 자리가 생기면 그 자리만 허용한다(정할 것 18, 36).
  [/휴먼 ?3D|휴먼쓰리디|스쿨코러스|schoolchorus|1600-?2852|6442-?1386|a0a0qq|mjpartner|366-?12-?00674|2020-경기하남-0730|(?<![a-z])mamikids\.com/i, "휴먼3D(마미키즈, 스쿨코러스)의 정보"],
  // '국내 제작' 딱지는 직접 만든 옷의 데이터 조건으로만 붙인다. 딱지 자리 밖에는 어디에도 없어야 한다.
  [/국내 ?(제작|생산)/, "'국내 제작', '국내 생산'"],
  [/(?<![0-9])1위|최저가|최대 규모|가장 많은|100 ?%|베스트|★|☆|후기 ?[0-9,]+ ?(개|건)|[0-9,]+ ?명이 /, "근거 없는 말이나 후기 숫자"],
  [/(?<![0-9,])0원|가격 ?문의|별도 ?문의/, "값이 없는 자리를 채운 말"],
  [/렌탈|렌트|고객님/, "쓰지 않기로 한 말(문구초안 1번)"],
];
// 화면의 값과 데이터가 같은지 볼 때 쓴다(딱지가 붙은 옷이 정말 직접 제작이고 제조국이 대한민국인지)
const { loadProducts } = await import("../src/_lib/catalog.js");
const rawById = new Map(loadProducts(SAMPLE).products.map((p) => [p.id, p]));
if (!SAMPLE) RULES.push([/본보기|example\.invalid|000-0000/, "검사용 본보기 값"]);

// 사이트 밖으로 나가는 링크는 정해 둔 곳만: 코디업 카페24, 네이버 예약, 카카오톡 채널, 공정위 사업자정보 확인
const OUT_OK = [/^https:\/\/codiup027\.cafe24\.com(\/|$)/, /^https:\/\/(booking|m\.booking|map)\.naver\.com\//, /^https:\/\/naver\.me\//, /^https:\/\/pf\.kakao\.com\//, /^https:\/\/www\.ftc\.go\.kr\/bizCommPop\.do\?wrkr_no=\d{10}$/];

const titles = new Map();
const descs = new Map();
for (const [file, html] of pages) {
  const name = "/" + relative(ROOT, file);
  const text = strip(html);
  let attrText = (html.match(/\b(?:alt|title|aria-label|content|placeholder)="[^"]*"/g) || []).join(" ");
  // '렌탈'은 대여 안내의 검색 설명에 한 번만 넣기로 했다(검색준비.md 2-1). 그 자리만 허용한다.
  if (name === "/rental/index.html") attrText = attrText.replace(/대여\(렌탈\)/g, "대여");
  for (const [re, label] of RULES) {
    const m = text.match(re) || attrText.match(re);
    if (m) errors.push(`${name}: ${label} → "${m[0]}"`);
  }
  // 옷 상세: '국내 제작' 딱지, 값, 옷 꼬리표가 데이터와 맞는지
  const pid = (name.match(/^\/p\/([a-z]\d+)\/index\.html$/) || [])[1];
  if (/<span class="made">/.test(html)) {
    const p = rawById.get(pid);
    if (!p || p.source !== "made" || p.info.madeIn !== "대한민국") errors.push(`${name}: 직접 제작이 아닌 옷에 '국내 제작' 딱지가 붙음`);
  }
  if (pid) {
    const p = rawById.get(pid);
    if (!p) errors.push(`${name}: 데이터에 없는 옷의 상세`);
    else {
      const hasPrice = /class="pd-price"[\s\S]*?<p class="row">/.test(html);
      if (hasPrice && !(p.rent.on && p.rent.price) && !(p.buy.on && p.buy.price)) errors.push(`${name}: 데이터에 값이 없는데 화면에 값이 있음`);
      const productLd = /"@type":"Product"/.test(html);
      if (productLd !== !!(p.buy.on && p.buy.price && p.status === "show")) errors.push(`${name}: 옷 꼬리표는 구매 값이 있는 옷에만 있어야 함`);
      if (productLd && !html.includes(`"price":"${p.buy.price}"`)) errors.push(`${name}: 꼬리표의 값이 데이터와 다름`);
      // '구매하기'는 구매가 되고 카페24 상품 번호가 있는 옷에만, 그 번호의 상품 주소로
      const buyHrefs = [...html.matchAll(/<a class="btn buy[^"]*" href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
      const wantBuy = p.buy.on === true && Number.isInteger(p.buy.cafe24No) && p.status === "show" ? `${site.shop.cafe24}/product/detail.html?product_no=${p.buy.cafe24No}` : null;
      if (!wantBuy && buyHrefs.length) errors.push(`${name}: 구매가 안 되거나 카페24 상품 번호가 없는 옷에 '구매하기'가 있음`);
      if (wantBuy && (buyHrefs.length !== 2 || buyHrefs.some((h) => h !== wantBuy))) errors.push(`${name}: '구매하기'가 본문과 아래 띠에 하나씩 있고 ${wantBuy} 로 가야 함 (${buyHrefs.join(", ") || "없음"})`);
      if (!!wantBuy !== /class="buy-note"/.test(html)) errors.push(`${name}: '결제는 카페24 화면에서' 한 줄은 '구매하기'가 있을 때만 있어야 함`);
    }
  }
  if (/&amp;(amp|lt|gt|quot|#39);/.test(html)) errors.push(`${name}: 특수 글자가 두 번 바뀌어 깨짐(&amp;amp; 등)`);

  // 머리 정보
  if (!/<html[^>]*\blang="ko"/.test(html)) errors.push(`${name}: <html lang="ko"> 없음`);
  if (!/<meta name="viewport"/.test(html)) errors.push(`${name}: viewport 없음`);
  const noindex = /<meta name="robots" content="noindex/.test(html);
  const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
  const desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
  if (len(title) < 2) errors.push(`${name}: 제목 없음`);
  if (!desc) errors.push(`${name}: 설명 없음`);
  if (!title.includes(site.name)) errors.push(`${name}: 제목에 브랜드 이름이 없음`);
  if (len(title) > 34) errors.push(`${name}: 제목이 ${len(title)}자(34자까지)`);
  const hidden = name === "/404.html"; // 검색에서 빼는 페이지는 설명이 짧아도 됨
  if (!hidden && (len(desc) < 30 || len(desc) > 90)) errors.push(`${name}: 설명이 ${len(desc)}자(30 ~ 90자)`);
  if (titles.has(title)) errors.push(`${name}: 제목이 ${titles.get(title)} 와 같음`);
  if (descs.has(desc)) errors.push(`${name}: 설명이 ${descs.get(desc)} 와 같음`);
  titles.set(title, name);
  descs.set(desc, name);
  const h1 = (html.match(/<h1[\s>]/g) || []).length;
  if (h1 !== 1) errors.push(`${name}: h1 이 ${h1}개`);

  // 검색 설정: 여는 날 전(indexable false)에는 모든 페이지에 noindex. 연 뒤에는 대표 주소가 있어야 하고 물음표가 없어야 한다.
  if (!site.indexable && !noindex) errors.push(`${name}: 여는 날 전인데 noindex 가 없음`);
  if (!site.indexable && /property="og:url"/.test(html)) errors.push(`${name}: 여는 날 전인데 og:url 이 있음(카카오톡 미리보기가 안 뜸)`);
  if (site.indexable && hidden && !noindex) errors.push(`${name}: 검색에서 빼는 페이지인데 noindex 가 없음`);
  if (site.indexable && !hidden && !noindex) {
    const canon = (html.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
    if (!canon || !canon.startsWith(site.url + "/") || canon.includes("?")) errors.push(`${name}: 대표 주소(canonical)가 없거나 꼴이 다름 → ${canon}`);
    else canonPages.add(canon);
    const ogUrl = (html.match(/<meta property="og:url" content="([^"]*)"/) || [])[1];
    if (canon && ogUrl !== canon) errors.push(`${name}: og:url 이 대표 주소와 다름 → ${ogUrl}`);
    const wantCanon = site.url + (name.endsWith("/index.html") ? name.slice(0, -"index.html".length) : name);
    if (canon && canon !== wantCanon) errors.push(`${name}: 대표 주소가 이 페이지의 주소가 아님 → ${canon}`);
  }
  if (noindex && /<link rel="canonical"/.test(html)) errors.push(`${name}: 검색에서 빼는 페이지에 대표 주소가 적혀 있음`);
  // 소유 확인 값(네이버, 구글): 값이 있으면 모든 페이지의 머리에 그대로 있어야 한다. 한번 넣은 뒤 빠지면 등록이 풀린다(검색준비.md 9번).
  for (const [k, metaName] of [["naver", "naver-site-verification"], ["google", "google-site-verification"]]) {
    const val = site.verification && site.verification[k];
    const got = (html.match(new RegExp(`<meta name="${metaName}" content="([^"]*)"`)) || [])[1];
    if (val && got !== val) errors.push(`${name}: ${metaName} 값이 없거나 다름`);
    if (!val && got !== undefined) errors.push(`${name}: site.json 에 없는 ${metaName} 값이 들어 있음`);
  }

  // 검색용 꼬리표(JSON-LD): 읽히는지, 빈 값이 없는지
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const body = JSON.stringify(JSON.parse(m[1]));
      if (/:null|:""|휴먼/.test(body)) errors.push(`${name}: 꼬리표에 빈 값이나 넣으면 안 되는 값`);
    } catch {
      errors.push(`${name}: 꼬리표(JSON-LD)가 읽히지 않음`);
    }
  }

  // 그림: 대체 글, 크기, 바깥 주소 금지
  for (const img of html.match(/<img\b[^>]*>/g) || []) {
    if (!/\balt="/.test(img)) errors.push(`${name}: 대체 글 자리가 없는 그림 ${img.slice(0, 80)}`);
    if (!/\bwidth="\d+"/.test(img) || !/\bheight="\d+"/.test(img)) errors.push(`${name}: width/height 없는 그림 ${img.slice(0, 80)}`);
    if (/src="https?:\/\//.test(img)) errors.push(`${name}: 바깥 주소 그림 ${img.slice(0, 80)}`);
  }
  for (const a of html.match(/<a\b[^>]*target="_blank"[^>]*>/g) || []) {
    if (!/rel="[^"]*noopener/.test(a)) errors.push(`${name}: 새 창 링크에 rel="noopener" 없음`);
  }

  // 링크와 파일 주소
  for (const m of html.matchAll(/<(a|link|script|img|source)\b[^>]*?\b(?:href|src)="([^"]+)"/g)) {
    const [, tag, url] = m;
    if (/^(mailto:|data:)/.test(url)) continue;
    if (tag === "link" && /\brel="canonical"/.test(m[0])) continue; // 대표 주소는 불러오는 파일이 아니다(꼴은 위에서 봄). 2026-12-17: 검색을 연 본보기 빌드에서 이 줄이 '바깥 파일'로 걸리는 것을 찾아 고침
    if (url.startsWith("tel:")) {
      const ok = [site.contact.phone, site.company.phone].filter(Boolean).map((p) => `tel:${p}`);
      if (!SAMPLE && !ok.includes(url)) errors.push(`${name}: site.json 에 없는 전화 링크 ${url}`);
      continue;
    }
    if (/^https?:/.test(url)) {
      if (tag === "script" && url.startsWith("https://static.cloudflareinsights.com/")) continue; // 방문 통계(빌드 변수가 있을 때만)
      if (tag !== "a") errors.push(`${name}: 바깥 파일을 불러옴 ${url}`);
      else if (!SAMPLE && !OUT_OK.some((re) => re.test(url))) errors.push(`${name}: 정해 두지 않은 바깥 링크 ${url}`);
      continue;
    }
    if (url.startsWith("#")) {
      if (url.length > 1 && !new RegExp(`\\bid="${url.slice(1)}"`).test(html)) errors.push(`${name}: 없는 위치 ${url}`);
      continue;
    }
    if (!url.startsWith("/")) { errors.push(`${name}: 상대 주소 ${url} (안쪽 주소는 모두 / 로 시작)`); continue; }
    const [path, hash] = url.split("#");
    const clean = path.split("?")[0];
    const target = resolve(clean);
    if (!target) { if (!(SAMPLE && tag === "a")) errors.push(`${name}: 깨진 링크 ${url}`); continue; }
    if (tag === "a" && target.endsWith(".html") && !clean.endsWith("/")) errors.push(`${name}: 주소가 / 로 끝나지 않음 ${url}`);
    if (hash && target.endsWith(".html") && !new RegExp(`\\bid="${hash}"`).test(pages.get(target) ?? "")) errors.push(`${name}: 없는 위치 ${url}`);
  }

  // 주소를 보냈을 때 뜨는 그림: 전체 주소, JPG 나 PNG, 파일이 있고 크기가 적은 값과 같음
  const og = html.match(/<meta property="og:image" content="([^"]*)"/);
  if (!og) errors.push(`${name}: og:image 없음`);
  else if (!og[1].startsWith(site.url + "/")) errors.push(`${name}: og:image 가 전체 주소가 아님 → ${og[1]}`);
  else {
    const path = og[1].slice(site.url.length);
    const file = join(ROOT, path);
    if (!/\.(jpe?g|png)$/.test(path)) errors.push(`${name}: og:image 가 JPG 나 PNG 가 아님 → ${path}`);
    else if (!existsSync(file)) errors.push(`${name}: og:image 파일이 없음 → ${path}`);
    else {
      const meta = await sharp(file).metadata();
      const w = +(html.match(/og:image:width" content="(\d+)"/) || [])[1];
      const h = +(html.match(/og:image:height" content="(\d+)"/) || [])[1];
      if (meta.width !== w || meta.height !== h) errors.push(`${name}: og:image 크기가 적은 값(${w}x${h})과 다름 → ${meta.width}x${meta.height}`);
    }
  }
}

// 사이트맵과 로봇 안내
{
  const sitemapFile = join(ROOT, "sitemap.xml");
  const robots = existsSync(join(ROOT, "robots.txt")) ? readFileSync(join(ROOT, "robots.txt"), "utf8") : "";
  if (!existsSync(sitemapFile)) errors.push("sitemap.xml 없음");
  else {
    const xml = readFileSync(sitemapFile, "utf8");
    if (!xml.startsWith("<?xml")) errors.push("sitemap.xml 이 <?xml 로 시작하지 않음");
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      if (!m[1].startsWith(site.url + "/")) { errors.push(`sitemap.xml: 대표 주소가 아닌 줄 ${m[1]}`); continue; }
      const t = resolve(m[1].slice(site.url.length));
      if (!t) errors.push(`sitemap.xml: 없는 페이지 ${m[1]}`);
      else if (/<meta name="robots" content="noindex/.test(pages.get(t) ?? "") && site.indexable) errors.push(`sitemap.xml: 검색에서 뺀 페이지가 적혀 있음 ${m[1]}`);
    }
    if (xml.includes("/404")) errors.push("sitemap.xml 에 없는 주소 안내가 적혀 있음");
    // 사이트맵과 대표 주소가 적힌 페이지는 같은 묶음이어야 한다(검색에 알리는 페이지 = 사이트맵의 주소)
    if (site.indexable) {
      const inMap = new Set([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
      for (const u of canonPages) if (!inMap.has(u)) errors.push(`sitemap.xml: 검색에 알리는 페이지가 빠져 있음 ${u}`);
      for (const u of inMap) if (!canonPages.has(u)) errors.push(`sitemap.xml: 대표 주소가 없는 페이지가 적혀 있음 ${u}`);
      if (inMap.size !== (xml.match(/<loc>/g) || []).length) errors.push("sitemap.xml: 같은 주소가 두 번 적혀 있음");
      notes.push(`검색을 연 모습: 사이트맵 ${inMap.size}줄이 대표 주소가 적힌 페이지와 같음`);
    }
  }
  if (!robots) errors.push("robots.txt 없음");
  // 로봇은 늘 들어오게 둔다. 여는 날 전에 검색에서 빼는 일은 noindex 가 한다(robots.txt 로 막으면 로봇이 noindex 를 읽지 못함. 검색준비.md 4-3).
  const blocked = /^Disallow:\s*\/\s*$/m.test(robots);
  const hasSitemapLine = robots.includes(`Sitemap: ${site.url}/sitemap.xml`);
  const locs = existsSync(sitemapFile) ? (readFileSync(sitemapFile, "utf8").match(/<loc>/g) || []).length : 0;
  if (blocked) errors.push("robots.txt: 로봇을 막고 있음(막으면 페이지의 noindex 를 읽지 못함. 검색에서 빼는 일은 site.json 의 indexable 로)");
  if (!/^User-agent: \*$/m.test(robots) || !/^Allow: \/$/m.test(robots)) errors.push("robots.txt: 'User-agent: *' 와 'Allow: /' 줄이 없음");
  if (site.indexable && !hasSitemapLine) errors.push("robots.txt: 검색을 열었는데 Sitemap 줄이 없음");
  if (site.indexable && !locs) errors.push("sitemap.xml: 검색을 열었는데 주소가 하나도 없음");
  if (!site.indexable && /^Sitemap:/m.test(robots)) errors.push("robots.txt: 여는 날 전인데 Sitemap 줄이 있음");
  if (!site.indexable && locs) errors.push(`sitemap.xml: 여는 날 전인데 주소가 ${locs}줄 적혀 있음`);
  if (!site.indexable) notes.push("검색에서 빼는 중(site.json 의 indexable: false. 모든 페이지에 noindex, 사이트맵은 빔). 여는 날 true 로 바꾸면 noindex, 대표 주소, og:url, 사이트맵, robots.txt 의 Sitemap 줄이 함께 바뀜");
}

// 비밀 값(구글 Apps Script 주소 같은 것)이 결과물에 들어가지 않았는지
for (const f of files.filter((f) => /\.(html|js|json|css|txt|xml|webmanifest)$/.test(f))) {
  const body = pages.get(f) ?? readFileSync(f, "utf8");
  if (/script\.google\.com\/macros\/s\//.test(body)) errors.push(`/${relative(ROOT, f)}: Apps Script 주소가 들어 있음`);
}

// 그림 한 장이 200KB 를 넘으면 휴대폰에서 느려진다
for (const f of files.filter((f) => /\.(webp|jpe?g|png|gif|avif)$/i.test(f))) {
  const size = statSync(f).size;
  if (size > 200 * 1024) errors.push(`/${relative(ROOT, f)}: 그림이 ${Math.round(size / 1024)}KB (200KB 를 넘음)`);
}

// 스타일: 골드는 줄과 테두리에만. 글자색으로 쓰면 안 된다(대비가 모자람). 화면 검사도 한 번 더 본다.
for (const f of files.filter((f) => f.endsWith(".css") && !f.includes("pretendard"))) {
  const css = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  if (/(?<![-a-z])color\s*:\s*(var\(--gold\)|#D9A21B)/i.test(css)) errors.push(`/${relative(ROOT, f)}: 골드를 글자색으로 씀`);
  if (/url\(\s*["']?https?:/.test(css)) errors.push(`/${relative(ROOT, f)}: 바깥 파일을 불러옴`);
}

console.log(`검사한 페이지 ${htmlFiles.length}개 (${ROOT})`);
for (const n of notes) console.log(`참고: ${n}`);
if (errors.length) {
  console.error(`\n문제 ${errors.length}건`);
  for (const e of errors) console.error(` - ${e}`);
  process.exit(1);
}
console.log("글자와 링크 검사 통과");
