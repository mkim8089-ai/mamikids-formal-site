// 옷 데이터(src/_data/products/*.json)의 틀 검사(docs/설계/데이터틀.md 5번). B3 의 check-draft.mjs 를 옮긴 것.
// 쓰는 법(저장소 맨 위 폴더에서):
//   node scripts/check-products.mjs          틀 검사(늘 통과해야 함)와 메뉴가 서는지 셈. 진짜 데이터와 본보기 값을 덮어쓴 데이터를 둘 다 본다
//   node scripts/check-products.mjs --open   여는 날 점검(가족이 줘야 하는 값이 비어 있으면 걸림. 진짜 데이터만)
// 사진 사본(src/img/products, src/_data/photos.json)이 데이터와 맞는지도 본다: 사본이 없거나 원본이 바뀌었으면 npm run images 를 다시 돌린다.
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { loadProducts } from "../src/_lib/catalog.js";

const photoRoot = "자료/상품사진";
const read = (f) => JSON.parse(readFileSync(join("src/_data", f), "utf8"));
const openDay = process.argv.includes("--open");
const photos = read("photos.json");
let failed = false;

for (const sample of openDay ? [false] : [false, true]) {
console.log(sample ? "\n[본보기 값을 덮어쓴 데이터]" : "[진짜 데이터]");
const loaded = loadProducts(sample);
const categories = loaded.categories;
const kinds = read("kinds.json");
const events = read("events.json");
const tones = read("tones.json");
const sizeTable = loaded.sizes;
const kindByKey = new Map(kinds.map((k) => [k.key, k]));
const eventKeys = new Set(events.map((e) => e.key));
const toneKeys = new Set(tones.map((t) => t.key));
const sizeKeys = new Set(sizeTable.map((s) => s.key));

const errors = []; // 틀 검사: 하나라도 있으면 main 에 못 올림
const todo = [];   // 여는 날 점검: 가족이 줘야 하는 값
const KEYS = ["id", "name", "draft", "kind", "who", "events", "summary", "addedOn", "status", "colors", "sizes", "rent", "buy", "parts", "notIncluded", "goesWith", "source", "info", "kc"];
const ID_RE = /^[dsa]\d{2,3}$/;
const PREFIX = { dress: "d", suit: "s", shoes: "a" };
const CUTS = new Set(["full", "knee", "half", "pair", "back", "detail", "flat"]);
const ids = new Map();
const all = [];

for (const c of categories) {
  const list = loaded.products.filter((x) => x.category === c.key).map(({ category, ...x }) => x);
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
        if (!existsSync(join(photoRoot, ph.file))) { errors.push(`${at}: 사진 파일이 없음 ${ph.file}`); continue; }
        // 줄인 사본: 있는지, 원본이 바뀌지 않았는지
        const m = photos.files[ph.file];
        if (!m) errors.push(`${at}: 사진 사본이 없음 ${ph.file} (npm run images)`);
        else {
          if (m.sha1 !== createHash("sha1").update(readFileSync(join(photoRoot, ph.file))).digest("hex").slice(0, 16)) errors.push(`${at}: 원본이 바뀌었는데 사본이 옛것 ${ph.file} (npm run images)`);
          for (const w of m.widths) if (!existsSync(`src/img/products/${m.slug}-${w}.webp`)) errors.push(`${at}: 사본 파일이 없음 ${m.slug}-${w}.webp`);
        }
        if (ph.card) {
          const cm = photos.cards[p.id];
          if (!cm || cm.w !== ph.card.w || cm.h !== ph.card.h) errors.push(`${at}: 카드용 자른 사본이 없거나 옛것 (npm run images)`);
          else for (const w of cm.widths) if (!existsSync(`src/img/products/${cm.slug}-card-${p.id}-${w}.webp`)) errors.push(`${at}: 카드용 사본 파일이 없음`);
          if (Math.abs(ph.card.w / ph.card.h - 0.8) > 0.01) errors.push(`${at}: 카드용으로 자를 자리는 가로세로 4:5`);
        }
        if (!CUTS.has(ph.cut)) errors.push(`${at}: 모르는 컷 '${ph.cut}'`);
      }
    }
    if (p.status !== "hide" && photoCount === 0) errors.push(`${at}: 보이는 옷인데 사진이 없음`);
    if (p.status !== "hide" && !photos.og[p.id]) errors.push(`${at}: 주소를 보냈을 때 뜨는 그림이 없음 (npm run images)`);
    if (!Array.isArray(p.notIncluded)) errors.push(`${at}: notIncluded 는 목록`);
    for (const d of p.draft || []) if (!KEYS.includes(d)) errors.push(`${at}: draft 에 틀에 없는 칸 '${d}'`);
    for (const s of p.sizes || []) {
      if (!sizeKeys.has(s.size)) errors.push(`${at}: sizes.json 에 없는 호수 '${s.size}'`);
      if (s.kc && !["safety", "supplier"].includes(s.kc.grade)) errors.push(`${at} ${s.size}: KC 등급은 safety, supplier 가운데 하나`);
    }
    for (const side of ["rent", "buy"]) {
      const v = p[side] || {};
      if (![true, false, null].includes(v.on)) errors.push(`${at}: ${side}.on 은 true, false, 또는 비움`);
      if (v.price !== null && !(Number.isInteger(v.price) && v.price > 0)) errors.push(`${at}: ${side}.price 는 원 단위 숫자거나 비움`);
      if (side === "rent" && v.value !== null && v.value !== undefined && !(Number.isInteger(v.value) && v.value > 0)) errors.push(`${at}: rent.value(옷값)는 원 단위 숫자거나 비움`);
      if (side === "rent" && !("value" in v)) errors.push(`${at}: rent.value(옷값) 칸이 없음`);
      if (v.on === false && !v.note) errors.push(`${at}: ${side} 가 안 되면 까닭(note)을 적어야 함`);
      if (side === "buy" && !("cafe24No" in v)) errors.push(`${at}: buy.cafe24No 칸이 없음`);
      if (side === "buy" && v.cafe24No !== null && v.cafe24No !== undefined && !(Number.isInteger(v.cafe24No) && v.cafe24No > 0)) errors.push(`${at}: buy.cafe24No(카페24 상품 번호)는 숫자거나 비움. 주소가 아니라 번호만 적는다`);
      if (side === "buy" && v.cafe24No && v.on !== true) errors.push(`${at}: 카페24 상품 번호가 있는데 buy.on 이 참이 아님(구매하기 단추가 서지 않음)`);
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
    if (p.rent.on && !p.rent.value && !(p.buy.on && p.buy.price)) need.push("옷값(변상의 위쪽 한도. 정51)");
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
const shown = all.filter((p) => p.status === "show"); // 메뉴와 목록에는 지금 보여 줄 수 있는 옷만('soon' 은 상세만 남음)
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

if (errors.length) { console.log(`틀 검사 실패 ${errors.length}건`); for (const e of errors) console.log("  - " + e); failed = true; }
else console.log("틀 검사 통과");
if (openDay) {
  console.log(`\n여는 날 점검: 값이 모자란 옷 ${todo.length}벌`);
  for (const t of todo) console.log("  - " + t);
  if (todo.length) process.exit(2);
}
}
process.exit(failed ? 1 : 0);
