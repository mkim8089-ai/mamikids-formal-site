// 떠 있는 사이트가 저장소의 빌드와 같은지 보는 검사(마미키즈의 check-live.mjs 를 포멀에 맞게 고쳐 씀. 포멀은 넘길 옛 주소가 없어 그 검사는 뺌).
// 바깥 주소를 받아야 해서 npm test 에는 들어 있지 않다. Cloudflare 에 올린 뒤 3분쯤 지나서 돌린다(순서는 docs/설계/여는날.md).
// 쓰는 법: npm run build && npm run check:live                         (site.json 의 진짜 주소를 봄)
//          npm run build && node scripts/check-live.mjs https://임시주소  (여는 날 전의 임시 주소를 봄)
//          node scripts/check-live.mjs http://localhost:8080 --dir _site_sample --sample   (본보기 빌드와 견줌. 검사의 검사 check-live-self.mjs 가 씀)
// 보는 것
// - 빌드(_site)의 모든 파일이 그 주소에서 열리고 내용이 같은지(올린 것이 다 떴는지, 옛 것이 남아 있지 않은지).
//   빌드 변수로 달라지는 곳은 빼고 견준다: 방문 통계 스크립트, 신청 받는 주소가 든 화면(신청서와 '신청한 뒤'. 제목만 견줌).
// - 신청 받는 주소가 들어 있는지와 그 꼴(값은 찍지 않는다. 시험 신청은 보내지 않는다)
// - 없는 주소가 404 와 안내 화면으로 나오는지
// - robots.txt 가 로봇을 막지 않는지, 검색 설정(site.json 의 indexable)과 홈의 noindex 가 맞는지
// - 방문 통계 스크립트가 처리방침의 방문 통계 칸(terms.json 의 privacy.analytics)과 맞는지
// - 진짜 주소일 때만: www 없는 주소와 .co.kr 이 어디로 가는지, http 가 https 로 넘어가는지, 소유 확인 값이 들어 있는지
// 실패하면 종료 코드 1. '참고'는 실패가 아니고 사람이 한 번 읽을 것.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const args = process.argv.slice(2);
const dirAt = args.indexOf("--dir");
const ROOT = dirAt >= 0 ? args[dirAt + 1] : "_site";
const baseArg = args.find((a, i) => !a.startsWith("--") && i !== dirAt + 1);
if (!existsSync(ROOT)) {
  console.error(`${ROOT} 폴더가 없어요. 먼저 npm run build 를 실행하세요.`);
  process.exit(1);
}
const site = JSON.parse(readFileSync("src/_data/site.json", "utf8"));
const terms = JSON.parse(readFileSync("src/_data/terms.json", "utf8"));
// --sample: 본보기 빌드(_site_sample)와 견줄 때. 본보기는 검색을 연 뒤의 모습이라 그 값으로 본다(검사의 검사가 씀).
if (args.includes("--sample")) {
  const smp = JSON.parse(readFileSync("src/_data/sample.json", "utf8"));
  Object.assign(site, { indexable: smp.site.indexable ?? site.indexable, verification: smp.site.verification ?? site.verification });
  Object.assign(terms.privacy, (smp.terms && smp.terms.privacy) || {});
}
const BASE = (baseArg || site.url).replace(/\/$/, "");
const isReal = BASE === site.url;
const errors = [];
const notes = [];
let requests = 0;
let otherServer = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 한 번 받기. 연결이 끊기거나 서버 쪽 오류(5xx)면 몇 번 다시 받는다.
async function get(url, { tries = 3 } = {}) {
  let last = null;
  for (let i = 0; i < tries; i++) {
    try {
      requests++;
      // accept 에 text/html 을 넣어야 브라우저가 받는 것과 같은 것을 받는다(Cloudflare 가 통계 스크립트를 저절로 붙이는지가 이 값으로 갈림. 마미키즈에서 겪음).
      const res = await fetch(url, { redirect: "manual", headers: { "user-agent": "mamikids-formal-check-live", accept: "text/html,*/*;q=0.8" }, signal: AbortSignal.timeout(30000) });
      const body = Buffer.from(await res.arrayBuffer());
      const server = (res.headers.get("server") || "").toLowerCase();
      last = { status: res.status, location: res.headers.get("location"), server, body };
      if (isReal && server !== "cloudflare") otherServer++;
      if (res.status < 500) return last;
    } catch (e) {
      last = { status: 0, location: null, server: "", body: Buffer.alloc(0), error: String((e.cause && e.cause.code) || e.name || e) };
    }
    await sleep(600 * (i + 1));
  }
  return last;
}
async function pool(items, size, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < items.length) await fn(items[next++]); }));
}
function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const BEACON = /\s*<script[^>]*src="https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js[^"]*"[^>]*><\/script>/g;
// 빌드 변수로 달라지는 곳을 지운 HTML. 저장소에는 그 값이 없으므로 양쪽에서 지우고 견준다.
const normalize = (html) => html.replace(BEACON, "").replace(/\s*<\/body>\s*<\/html>\s*$/, "</body></html>");
const titleOf = (html) => (html.match(/<title>([^<]*)<\/title>/) || [])[1] || "";
// 신청 받는 주소(스크립트가 읽는 값 묶음의 endpoint). 값은 어디에도 찍지 않는다.
const endpointOf = (html) => { const m = html.match(/"endpoint":"([^"]*)"/); return m ? m[1] : null; };
const ENDPOINT_OK = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
function firstDiff(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const cut = (s) => s.slice(Math.max(0, i - 30), i + 50).replace(/\s+/g, " ");
  return `저장소 '${cut(a)}' / 떠 있는 것 '${cut(b)}'`;
}

// 1. 홈이 열리는지, 방문 통계
const home = await get(`${BASE}/`);
if (!home || home.status !== 200) {
  console.error(`떠 있는 사이트 검사 실패: ${BASE}/ 가 열리지 않음 (${home ? home.status || home.error : "응답 없음"})`);
  process.exit(1);
}
const homeHtml = home.body.toString("utf8");
const beacons = (homeHtml.match(/static\.cloudflareinsights\.com\/beacon\.min\.js/g) || []).length;
notes.push(`방문 통계 ${beacons ? "켜짐" : "꺼짐"}`);
// 방문 통계를 쓰면 처리방침에 그 문장이 나와야 한다(terms.json 의 privacy.analytics. 정할 것 40).
// Cloudflare 가 스크립트를 저절로 붙여 두는 일이 있어서(마미키즈 2026-11-29) 떠 있는 것을 보고 맞춘다.
if (beacons && terms.privacy.analytics !== true) errors.push("방문 통계 스크립트가 떠 있는데 처리방침의 방문 통계 칸(terms.json 의 privacy.analytics)이 켜져 있지 않음. Cloudflare 의 Web Analytics 를 끄거나, 쓰기로 했으면 그 칸을 켜기(정할 것 40)");
if (!beacons && terms.privacy.analytics === true) errors.push("처리방침에는 방문 통계를 쓴다고 적혀 있는데(terms.json 의 privacy.analytics) 떠 있는 사이트에 통계 스크립트가 없음");
if (beacons > 1) errors.push(`방문 통계 스크립트가 한 페이지에 ${beacons}개(두 번 세어짐. 빌드 변수 ANALYTICS_TOKEN 과 Cloudflare 가 저절로 넣는 것 가운데 하나만 쓰기)`);

// 2. 빌드의 모든 파일
const files = walk(ROOT).map((f) => relative(ROOT, f).split(sep).join("/"));
let same = 0;
const differing = [];
const withEndpoint = []; // 신청 받는 주소가 들어 있어 글이 저장소 빌드와 다른 화면
let badEndpoint = false;
await pool(files, 8, async (rel) => {
  if (rel === "404.html") return; // 없는 주소 안내는 아래에서 따로 본다
  const path = "/" + (rel.endsWith("index.html") ? rel.slice(0, -"index.html".length) : rel);
  const res = await get(BASE + encodeURI(path));
  if (res.status !== 200) { errors.push(`${path}: ${res.status || res.error}`); return; }
  const local = readFileSync(join(ROOT, rel));
  if (!rel.endsWith(".html")) {
    if (local.equals(res.body)) same++;
    else differing.push(`${path}: 내용이 다름 (저장소 ${local.length}바이트, 떠 있는 것 ${res.body.length}바이트)`);
    return;
  }
  const a = normalize(local.toString("utf8"));
  const b = normalize(res.body.toString("utf8"));
  const liveEp = endpointOf(b);
  if (liveEp && !endpointOf(a)) {
    // 신청 받는 주소는 저장소에 없고 Cloudflare 빌드 변수에만 있다. 주소가 있으면 단추와 안내 글이 달라지므로 제목만 견준다.
    withEndpoint.push(path);
    if (!ENDPOINT_OK.test(liveEp)) badEndpoint = true;
    if (titleOf(a) !== titleOf(b)) differing.push(`${path}: 제목이 다름`);
    else same++;
  } else if (a === b) same++;
  else differing.push(`${path}: ${firstDiff(a, b)}`);
});
if (differing.length) {
  errors.push(`저장소 빌드와 내용이 다른 파일 ${differing.length}개. main 에 올린 지 몇 분 안 됐으면 잠시 뒤 다시, 아니면 Cloudflare 의 배포가 실패했는지 보기`);
  for (const d of differing.slice(0, 12)) errors.push("  " + d);
}

// 3. 신청 받는 주소
{
  const hasApply = files.includes("apply/index.html");
  if (withEndpoint.length) {
    notes.push(`신청 받는 주소가 들어 있음(${withEndpoint.join(", ")}. 이 화면들은 제목만 견줌. 주소가 있을 때의 글은 npm test 의 본보기 화면 검사가 봄)`);
    if (badEndpoint) errors.push("신청 받는 주소의 꼴이 구글 Apps Script 주소(https://script.google.com/macros/s/…/exec)가 아님. Cloudflare 빌드 변수 RESERVE_ENDPOINT 확인");
  } else if (hasApply) {
    const msg = "신청서(/apply/)에 신청 받는 주소가 없음. 지금은 손님이 적은 것을 복사해 카카오톡으로 보내는 길로만 돎(Cloudflare 빌드 변수 RESERVE_ENDPOINT. 정할 것 81)";
    // 장부를 구글에 두기로 하고 처리방침에도 그렇게 적었으면(privacy.overseas) 주소가 꼭 있어야 한다.
    if (isReal && terms.privacy.overseas === true) errors.push(msg);
    else notes.push(msg);
  } else notes.push("신청서(/apply/)는 아직 서지 않음(대여 되는 옷, 연락처, 처리방침, 대여 약관이 다 있어야 섬. npm run check:open)");
}

// 4. 없는 주소
{
  const res = await get(`${BASE}/no-such-page-for-check/`);
  const local = readFileSync(join(ROOT, "404.html"), "utf8");
  if (res.status !== 404) errors.push(`없는 주소가 ${res.status || res.error} 로 나옴(기대: 404. wrangler.jsonc 의 not_found_handling)`);
  else if (normalize(res.body.toString("utf8")) !== normalize(local)) errors.push("없는 주소 안내 화면이 저장소 빌드와 다름");
}

// 5. 검색 설정. 파일이 같은지는 위에서 봤고, 여기서는 떠 있는 것만 보고 한 번 더 말로 짚는다.
{
  const res = await get(`${BASE}/robots.txt`);
  const text = res.body.toString("utf8");
  if (/^Disallow:\s*\/\s*$/m.test(text)) errors.push("robots.txt 가 로봇을 막고 있음(막으면 페이지의 noindex 를 읽지 못함. 검색준비.md 4-3)");
  const liveNoindex = /<meta name="robots" content="noindex/.test(homeHtml);
  const liveCanon = (homeHtml.match(/<link rel="canonical" href="([^"]*)"/) || [])[1];
  if (!site.indexable && !liveNoindex) errors.push("여는 날 전(site.json 의 indexable 이 false)인데 떠 있는 홈에 noindex 가 없음");
  if (site.indexable && liveNoindex) errors.push("검색을 열었는데(indexable 이 true) 떠 있는 홈에 noindex 가 남아 있음");
  if (site.indexable && liveCanon !== `${site.url}/`) errors.push(`홈의 대표 주소가 ${site.url}/ 가 아님 → ${liveCanon}`);
  if (site.indexable && !text.includes(`Sitemap: ${site.url}/sitemap.xml`)) errors.push("robots.txt 에 사이트맵 주소가 없음");
  notes.push(site.indexable ? "검색에 열려 있음" : "검색에서 빠져 있음(여는 날 전. 모든 페이지에 noindex)");
  if (isReal && site.indexable) for (const [k, label] of [["naver", "네이버 서치어드바이저"], ["google", "구글 서치 콘솔"]]) {
    if (!(site.verification && site.verification[k])) notes.push(`${label}의 소유 확인 값이 아직 없음(등록 순서는 docs/설계/검색준비.md 9번. 값을 주면 site.json 에 넣음)`);
  }
}

// 6. 다른 이름으로 들어왔을 때(진짜 주소일 때만). 넘기는 설정은 Cloudflare 화면에서 아드님이 한다(검색준비.md 4-2).
if (isReal) {
  const real = new URL(site.url);
  const apex = real.host.replace(/^www\./, "");
  const kr = apex.replace(/\.com$/, ".co.kr");
  const probe = "/rental/";
  for (const [h, what] of [[apex, "www 없는 주소"], [kr, ".co.kr 주소"], [`www.${kr}`, ".co.kr 주소(www)"]]) {
    const res = await get(`https://${h}${probe}`, { tries: 2 });
    const want = `${site.url}${probe}`;
    if (res.status >= 301 && res.status <= 308 && res.location && new URL(res.location, `https://${h}`).href === want) continue; // 같은 길로 넘어감
    if (res.status === 200) notes.push(`${what} https://${h} 가 넘어가지 않고 같은 사이트로 열림. ${site.url} 로 넘기는 것을 권함(검색준비.md 4-2${h === apex ? "" : ", 정할 것 62"})`);
    else if (res.status === 0) notes.push(`${what} https://${h} 가 열리지 않음(${res.error}). 아직 붙이지 않았으면 그대로 둬도 되지만, 매장이나 인쇄물에 적은 주소라면 붙이기`);
    else errors.push(`${what} https://${h}${probe}: ${res.status} ${res.location || ""} (기대: ${want} 로 넘어감)`);
  }
  for (const h of [real.host, apex]) {
    try {
      requests++;
      const res = await fetch(`http://${h}${probe}`, { redirect: "manual", signal: AbortSignal.timeout(20000) });
      const loc = res.headers.get("location") || "";
      if (!(res.status >= 301 && res.status <= 308 && loc.startsWith("https://"))) notes.push(`http://${h} 가 https 로 넘어가지 않음(${res.status}). Cloudflare 의 '항상 HTTPS 사용'(Always Use HTTPS) 확인. 매장 유리문에 적힌 주소가 http:// 로 시작함`);
    } catch {
      notes.push(`http://${h} 는 이 실행 환경에서 받아 보지 못함`);
    }
  }
  if (otherServer) notes.push(`Cloudflare 가 아닌 서버가 답한 요청 ${otherServer}건(네임서버가 다 퍼지기 전이면 옛 서버로 갈 수 있음)`);
}

for (const n of notes) console.log(" 참고: " + n);
if (errors.length) {
  console.error(`떠 있는 사이트 검사 실패 (${BASE}) ${errors.length}건`);
  for (const e of errors.slice(0, 80)) console.error(" - " + e);
  process.exit(1);
}
console.log(`떠 있는 사이트 검사 통과 (${BASE}): 파일 ${same}개가 저장소 빌드(${ROOT})와 같음, 요청 ${requests}번`);
