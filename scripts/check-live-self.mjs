// 떠 있는 사이트 검사(check-live.mjs)가 제대로 잡아내는지 보는 검사. 사이트가 아직 어디에도 올라가 있지 않아서,
// 이 컴퓨터 안에 작은 서버를 띄워 빌드 폴더를 그대로 내주거나 일부러 망가뜨려 내주고 check-live 가 통과와 실패를 맞게 가르는지 본다.
// 바깥으로 나가는 요청은 없다. npm test 에 들어 있다(빌드와 본보기 빌드가 끝난 뒤).
// 쓰는 법: node scripts/check-live-self.mjs
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
const FAKE_ENDPOINT = "https://script.google.com/macros/s/SELFTEST_not_a_real_address/exec"; // 진짜 주소가 아니다. 꼴만 맞춘 것

// dir 을 내주는 서버. change(path, body, status) 가 돌려주는 것으로 바꿔 내준다.
function serve(dir, change = (p, body, status) => ({ body, status })) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
    let file = join(dir, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    let status = 200;
    if (!existsSync(file) || !statSync(file).isFile()) { file = join(dir, "404.html"); status = 404; }
    const out = change(path, readFileSync(file), status);
    res.writeHead(out.status, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(out.body);
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}
function run(base, dir) {
  return new Promise((ok) => {
    const child = spawn("node", ["scripts/check-live.mjs", base, "--dir", dir, ...(dir === "_site_sample" ? ["--sample"] : [])]);
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => ok({ code, out }));
  });
}
const html = (fn) => (path, body, status) => (path.endsWith("/") || path.endsWith(".html") ? { body: Buffer.from(fn(body.toString("utf8"), path)), status } : { body, status });

// [이름, 폴더, 내주는 것을 바꾸는 법, 기대(통과면 0), 결과 글에 꼭 있어야 하는 말, 있으면 안 되는 말]
const cases = [
  ["그대로 내줌", "_site", undefined, 0, "검사 통과"],
  ["홈의 글 한 곳이 다름(옛 배포가 남은 꼴)", "_site", html((s, p) => (p === "/" ? s.replace("</h1>", " 옛글</h1>") : s)), 1, "내용이 다른 파일 1개"],
  ["스타일 파일이 안 열림", "_site", (p, body, status) => (p === "/css/site.css" ? { body: Buffer.from("no"), status: 404 } : { body, status }), 1, "/css/site.css: 404"],
  ["없는 주소가 200 으로 나옴", "_site", (p, body, status) => ({ body, status: status === 404 ? 200 : status }), 1, "없는 주소가 200"],
  ["Cloudflare 가 방문 통계 스크립트를 저절로 붙임", "_site", html((s) => s.replace("</body>", `<script defer src="https://static.cloudflareinsights.com/beacon.min.js/vabc" data-cf-beacon='{"token": "x"}'></script></body>`)), 1, "방문 통계 스크립트가 떠 있는데"],
  ["robots.txt 가 로봇을 막음", "_site", (p, body, status) => (p === "/robots.txt" ? { body: Buffer.from("User-agent: *\nDisallow: /\n"), status } : { body, status }), 1, "로봇을 막고 있음"],
  ["홈의 noindex 가 빠짐(여는 날 전인데 검색에 열림)", "_site", html((s, p) => (p === "/" ? s.replace(/\s*<meta name="robots"[^>]*>/, "") : s)), 1, "noindex 가 없음"],
];
if (existsSync("_site_sample/apply/index.html")) {
  const withEp = (ep) => html((s) => s.replace(/("endpoint":)""/g, `$1"${ep}"`));
  cases.push(
    ["본보기 빌드를 그대로 내줌(신청서가 선 모습)", "_site_sample", undefined, 0, "신청 받는 주소가 없음"],
    ["신청 받는 주소가 들어 있음", "_site_sample", withEp(FAKE_ENDPOINT), 0, "신청 받는 주소가 들어 있음", "SELFTEST"],
    ["신청 받는 주소의 꼴이 다름", "_site_sample", withEp("https://selftest.invalid/x"), 1, "꼴이 구글 Apps Script 주소", "selftest.invalid"],
    ["검색을 열었는데 홈에 noindex 가 남음", "_site_sample", html((s, p) => (p === "/" ? s.replace("<title>", '<meta name="robots" content="noindex, nofollow"><title>') : s)), 1, "noindex 가 남아 있음"],
    ["처리방침에는 방문 통계를 쓴다고 적었는데 통계 스크립트가 없음", "_site_sample", undefined, 1, "통계 스크립트가 없음"],
    ["검색을 열었는데 robots.txt 에 사이트맵 줄이 없음", "_site_sample", (p, body, status) => (p === "/robots.txt" ? { body: Buffer.from("User-agent: *\nAllow: /\n"), status } : { body, status }), 1, "사이트맵 주소가 없음"],
  );
} else console.log(" 참고: _site_sample 이 없어 신청 받는 주소 시험 셋은 건너뜀(npm run check:screens 가 만듦)");

let failed = 0;
for (const [name, dir, change, wantCode, must, mustNot] of cases) {
  if (!existsSync(dir)) { console.error(` - ${name}: ${dir} 폴더가 없음. 먼저 npm run build`); failed++; continue; }
  // 본보기 값은 처리방침에 방문 통계를 쓴다고 적은 모습이라, 본보기를 내줄 때는 통계 스크립트를 붙여 내준다(붙지 않은 꼴은 맨 아래 시험이 봄).
  const beacon = html((s) => s.replace("</body>", `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "selftest"}'></script></body>`));
  const base = change || ((p, body, status) => ({ body, status }));
  const serveAs = dir === "_site_sample" && !name.includes("통계 스크립트가 없음") ? (p, body, status) => { const o = base(p, body, status); return beacon(p, o.body, o.status); } : base;
  const server = await serve(dir, serveAs);
  const { code, out } = await run(`http://127.0.0.1:${server.address().port}`, dir);
  server.close();
  const why = [];
  if (code !== wantCode) why.push(`종료 코드 ${code}(기대 ${wantCode})`);
  if (!out.includes(must)) why.push(`결과에 '${must}' 가 없음`);
  if (mustNot && out.includes(mustNot)) why.push(`결과에 찍히면 안 되는 '${mustNot}' 가 있음`);
  if (why.length) { failed++; console.error(` - ${name}: ${why.join(", ")}\n${out.split("\n").map((l) => "     " + l).join("\n")}`); }
}
if (failed) { console.error(`떠 있는 사이트 검사의 검사 실패 ${failed}건`); process.exit(1); }
console.log(`떠 있는 사이트 검사의 검사 통과 (${cases.length}가지: 같은 것은 통과시키고 다른 것은 잡아냄)`);
