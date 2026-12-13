// 검색 준비 초안(seo.json)을 시험하는 검사. 만들기(D) 때 scripts/check-site.mjs 에 합친다.
// 쓰는 법(저장소 맨 위 폴더에서): node docs/설계/데이터초안/check-seo.mjs [--show]
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => JSON.parse(readFileSync(join(here, f), "utf8"));
const seo = read("seo.json");
const kinds = read("kinds.json");
const show = process.argv.includes("--show");
const len = (s) => [...s].length;
const errors = [];
const rows = [];
const USE = { both: "대여와 구매", rent: "대여", buy: "구매", none: "" };
const tidy = (s) => s.replace(/\s+/g, " ").trim();
const full = (p, main) => (p.brandFirst ? seo.site.name + seo.site.titleSep + main : main + seo.site.titleSep + seo.site.name);
const L = seo.limits;

function check(where, title, desc, p = {}) {
  const t = full(p, title);
  rows.push({ where, title: t, tl: len(t), desc, dl: desc ? len(desc) : 0 });
  if (len(title) > L.titleMain) errors.push(`${where}: 제목이 ${len(title)}자(${L.titleMain}자까지)`);
  if (len(t) > L.titleFull) errors.push(`${where}: 브랜드까지 붙인 제목이 ${len(t)}자(${L.titleFull}자까지)`);
  if (desc !== null && p.index !== false && (len(desc) < L.descMin || len(desc) > L.descMax)) errors.push(`${where}: 설명이 ${len(desc)}자(${L.descMin} ~ ${L.descMax}자)`);
  for (const w of seo.avoid) if ((title + " " + (desc || "")).includes(w)) errors.push(`${where}: 쓰지 않는 말 '${w}'`);
  if (/[{}]/.test(title + (desc || ""))) errors.push(`${where}: 채워지지 않은 자리`);
}

const urls = new Set();
for (const p of seo.pages) {
  if (urls.has(p.url)) errors.push(`${p.key}: 주소가 겹침`);
  urls.add(p.url);
  if (!p.url.startsWith("/") || !(p.url.endsWith("/") || p.url === "/404.html")) errors.push(`${p.key}: 주소 꼴`);
  const uses = p.useWord ? Object.keys(USE) : ["none"];
  for (const u of uses) {
    const title = tidy(p.title.replace("{use}", USE[u]));
    let desc = p.description;
    check(p.useWord ? `${p.key}(${u})` : p.key, title, desc, p);
  }
  for (const a of p.titleAlt || []) check(`${p.key}(${a.when})`, a.title, p.description, p);
  for (const a of p.descriptionAlt || []) check(`${p.key}(${a.when})`, p.title, a.description, p);
  if (!p.index && p.sitemap) errors.push(`${p.key}: 검색에서 뺀 페이지가 사이트맵에 있음`);
}
// 같은 제목이나 설명이 두 페이지에 쓰이면 안 됨(쓰임 갈래가 같은 것끼리 견줌)
for (const key of ["title", "desc"]) {
  const seen = new Map();
  for (const r of rows) {
    if (!r[key]) continue;
    const base = r.where.replace(/\(.*\)$/, "");
    if (seen.has(r[key]) && seen.get(r[key]) !== base) errors.push(`${r.where}: ${key === "title" ? "제목" : "설명"}이 ${seen.get(r[key])} 과 같음`);
    seen.set(r[key], base);
  }
}
// 옷 16벌에 틀을 대 봄
const kindName = new Map(kinds.map((k) => [k.key, k.name]));
const P = seo.product;
let products = 0;
for (const c of ["dress", "suit", "shoes"]) {
  for (const p of read(`products-${c}.json`)) {
    products++;
    const use = p.rent.on && p.buy.on ? "both" : p.rent.on ? "rent" : p.buy.on ? "buy" : "none";
    const title = tidy(P.title.replace("{name}", p.name).replace("{use}", USE[use]));
    const whoKind = tidy(`${P.who[p.who] || "아이"} ${kindName.get(p.kind) || ""}`);
    const desc = tidy(P.description.replace("{whoKind}", whoKind).replace("{summary}", p.summary).replace("{useSentence}", P.useSentence[use]));
    check(`p/${p.id}`, title, desc);
    // 가장 긴 꼴(대여와 구매)도 넘치지 않는지
    const longest = tidy(P.title.replace("{name}", p.name).replace("{use}", USE.both));
    if (len(longest) > L.titleMain) errors.push(`p/${p.id}: '대여와 구매'를 붙이면 제목이 ${len(longest)}자`);
  }
}
if (show) for (const r of rows) console.log(`${r.where}\t${r.tl}\t${r.title}\t${r.dl}\t${r.desc ?? "(없음)"}`);
const idx = seo.pages.filter((p) => p.index).length;
console.log(`페이지 ${seo.pages.length}줄(검색에 보이는 것 ${idx}, 빼는 것 ${seo.pages.length - idx}), 옷 ${products}벌, 견준 글 ${rows.length}줄`);
console.log(`제목 길이(브랜드 포함) ${Math.min(...rows.map((r) => r.tl))} ~ ${Math.max(...rows.map((r) => r.tl))}자, 설명 길이 ${Math.min(...rows.filter((r) => r.dl).map((r) => r.dl))} ~ ${Math.max(...rows.map((r) => r.dl))}자`);
if (errors.length) { console.log(`\n걸린 것 ${errors.length}개`); for (const e of errors) console.log(" - " + e); process.exit(1); }
console.log("통과");
