// 데이터 틀 초안(docs/설계/데이터틀.md)을 시험하는 검사. 만들기(D) 때 scripts/check-products.mjs 의 바탕이 된다.
// 쓰는 법(저장소 맨 위 폴더에서):
//   node docs/설계/데이터초안/check-draft.mjs          틀 검사(늘 통과해야 함)와 메뉴가 서는지 셈
//   node docs/설계/데이터초안/check-draft.mjs --open   여는 날 점검(가족이 줘야 하는 값이 비어 있으면 걸림)
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const photoRoot = join(here, "../../../자료/상품사진");
const read = (f) => JSON.parse(readFileSync(join(here, f), "utf8"));
const openDay = process.argv.includes("--open");

const categories = read("categories.json");
const kinds = read("kinds.json");
const events = read("events.json");
const tones = read("tones.json");
const sizeTable = read("sizes.json");
const kindByKey = new Map(kinds.map((k) => [k.key, k]));
const eventKeys = new Set(events.map((e) => e.key));
const toneKeys = new Set(tones.map((t) => t.key));
const sizeKeys = new Set(sizeTable.map((s) => s.key));

const errors = []; // 틀 검사: 하나라도 있으면 main 에 못 올림
const todo = [];   // 여는 날 점검: 가족이 줘야 하는 값
const KEYS = ["id", "name", "draft", "kind", "who", "events", "summary", "addedOn", "status", "colors", "sizes", "rent", "buy", "parts", "goesWith", "source", "info", "kc"];
const ID_RE = /^[dsa]\d{2,3}$/;
const PREFIX = { dress: "d", suit: "s", shoes: "a" };
const CUTS = new Set(["full", "knee", "half", "pair", "back", "detail", "flat"]);
const ids = new Map();
const all = [];

for (const c of categories) {
  const list = read(`products-${c.key}.json`);
  for (const p of list) {
    const at = `${c.key} ${p.id || "(id 없음)"}`;
    for (const k of KEYS) if (!(k in p)) errors.push(`${at}: '${k}' 칸이 없음`);
    for (const k of Object.keys(p)) if (!KEYS.includes(k)) errors.push(`${at}: 틀에 없는 칸 '${k}'`);
    if (!ID_RE.test(p.id || "")) errors.push(`${at}: id 꼴이 틀림(글자 하나와 숫자 두세 자리)`);
    else if (p.id[0] !== PREFIX[c.key]) errors.push(`${at}: id 첫 글자가 이 품목(${PREFIX[c.key]})과 다름`);
    if (ids.has(p.id)) errors.push(`${at}: id 가 ${ids.get(p.id)} 와 겹침`);
    ids.set(p.id, c.key);
    const kind = kindByKey.get(p.kind);
    if (!kind) errors.push(`${at}: kinds.json 에 없는 갈래 '${p.kind}'`);
    else if (kind.category !== c.key) errors.push(`${at}: 갈래 '${p.kind}' 는 ${kind.category} 품목의 것`);
    if (!["girl", "boy", "both"].includes(p.who)) errors.push(`${at}: who 는 girl, boy, both 가운데 하나`);
    if (!["show", "soon", "hide"].includes(p.status)) errors.push(`${at}: status 는 show, soon, hide 가운데 하나`);
    if (![null, "import", "made"].includes(p.source)) errors.push(`${at}: source 는 import, made, 또는 비움`);
    for (const e of p.events || []) if (!eventKeys.has(e)) errors.push(`${at}: events.json 에 없는 행사 '${e}'`);
    if (/·/.test(JSON.stringify(p))) errors.push(`${at}: 가운뎃점이 있음`);
    const codes = new Set();
    let photoCount = 0;
    for (const col of p.colors || []) {
      if (!/^[a-z]{2,3}$/.test(col.code || "")) errors.push(`${at}: 색 code 는 영어 소문자 두세 자`);
      if (codes.has(col.code)) errors.push(`${at}: 색 code '${col.code}' 가 겹침`);
      codes.add(col.code);
      if (!toneKeys.has(col.tone)) errors.push(`${at}: tones.json 에 없는 색 계열 '${col.tone}'`);
      for (const ph of col.photos || []) {
        photoCount++;
        if (!existsSync(join(photoRoot, ph.file))) errors.push(`${at}: 사진 파일이 없음 ${ph.file}`);
        if (!CUTS.has(ph.cut)) errors.push(`${at}: 모르는 컷 '${ph.cut}'`);
      }
    }
    if (p.status === "show" && photoCount === 0) errors.push(`${at}: 보이는 옷인데 사진이 없음`);
    for (const s of p.sizes || []) {
      if (!sizeKeys.has(s.size)) errors.push(`${at}: sizes.json 에 없는 호수 '${s.size}'`);
      if (s.kc && !["safety", "supplier"].includes(s.kc.grade)) errors.push(`${at} ${s.size}: KC 등급은 safety, supplier 가운데 하나`);
    }
    for (const side of ["rent", "buy"]) {
      const v = p[side] || {};
      if (![true, false, null].includes(v.on)) errors.push(`${at}: ${side}.on 은 true, false, 또는 비움`);
      if (v.price !== null && !(Number.isInteger(v.price) && v.price > 0)) errors.push(`${at}: ${side}.price 는 원 단위 숫자거나 비움`);
      if (v.on === false && !v.note) errors.push(`${at}: ${side} 가 안 되면 까닭(note)을 적어야 함`);
    }
    if (p.source !== "made" && /국내 ?(제작|생산)/.test(JSON.stringify([p.name, p.summary]))) errors.push(`${at}: 직접 제작이 아닌데 '국내 제작'이라는 말이 있음`);
    all.push({ ...p, category: c.key });

    // 여는 날 점검
    if (p.status !== "show") continue;
    const need = [];
    if (p.draft.length) need.push(`임시로 적은 칸(${p.draft.join(", ")})`);
    if (p.rent.on === null && p.buy.on === null) need.push("대여인지 구매인지");
    if (p.rent.on === false && p.buy.on === false) need.push("대여도 구매도 안 되면 status 를 soon 으로");
    if (p.rent.on && p.rent.price === null) need.push("대여 값");
    if (p.buy.on && p.buy.price === null) need.push("구매 값");
    if (p.buy.on && p.buy.cafe24No === null) need.push("카페24 상품 번호");
    if (!p.sizes.length) need.push("호수");
    if (p.source === null) need.push("사입인지 직접 제작인지");
    for (const k of ["material", "age", "madeIn", "care"]) if (!p.info[k]) need.push(`옷 정보 ${k}`);
    if (!p.info.maker && !p.info.importer) need.push("제조자나 수입자");
    if (p.source === "import" && !p.info.importer) need.push("수입자");
    const kcMissing = !p.kc.grade && !(p.sizes.length && p.sizes.every((s) => s.kc && s.kc.grade));
    if (kcMissing) need.push("KC 등급");
    const safetyNoMissing = (p.kc.grade === "safety" && !p.kc.no) || p.sizes.some((s) => s.kc && s.kc.grade === "safety" && !s.kc.no);
    if (safetyNoMissing) need.push("안전확인 신고번호");
    if (p.colors.every((c) => c.photos.every((ph) => ph.small))) need.push("큰 사진(원본)");
    if (need.length) todo.push(`${p.id} ${p.name}: ${need.join(" / ")}`);
  }
}
for (const p of all) for (const g of p.goesWith) if (!ids.has(g.id)) errors.push(`${p.id}: 함께 입는 옷 '${g.id}' 가 없음`);

// 메뉴가 서는지: 보이는 옷이 한 벌이라도 있는 칸만
const shown = all.filter((p) => p.status !== "hide");
console.log(`옷 ${all.length}벌 (보이는 것 ${shown.length}벌), 사진 ${new Set(all.flatMap((p) => p.colors.flatMap((c) => c.photos.map((ph) => ph.file)))).size}장`);
for (const e of events.filter((e) => e.page)) {
  const n = shown.filter((p) => p.events.includes(e.key)).length;
  console.log(`  메뉴 '${e.menu}' ${e.page}: ${n}벌 → ${n ? "섬" : "서지 않음"}`);
}
for (const c of categories) {
  const mine = shown.filter((p) => p.category === c.key);
  const byKind = kinds.filter((k) => k.category === c.key).map((k) => `${k.name} ${mine.filter((p) => p.kind === k.key).length}`).join(", ");
  console.log(`  메뉴 '${c.name}' ${c.url}: ${mine.length}벌 → ${mine.length ? "섬" : "서지 않음"} (${byKind})`);
}
const filters = { who: new Set(shown.map((p) => p.who)), color: new Set(shown.flatMap((p) => p.colors.map((c) => c.tone))) };
console.log(`  걸러 보기에 나올 값: 누가 ${[...filters.who].join(", ")} / 색 계열 ${[...filters.color].join(", ")}`);

if (errors.length) { console.log(`\n틀 검사 실패 ${errors.length}건`); for (const e of errors) console.log("  - " + e); process.exit(1); }
console.log("\n틀 검사 통과");
if (openDay) {
  console.log(`\n여는 날 점검: 값이 모자란 옷 ${todo.length}벌`);
  for (const t of todo) console.log("  - " + t);
  if (todo.length) process.exit(2);
}
