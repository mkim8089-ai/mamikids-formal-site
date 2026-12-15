// 안내 화면의 글(src/_data/guide.json)과 대여 규정의 값(terms.json)이 서로 맞는지 보는 검사. 화면을 만들기 전에 돈다(npm run check:data).
// 보는 것: 글 속의 {자리}가 terms.json 이나 site.json 에 있는 칸인지(오타로 줄이 조용히 빠지는 일을 막는다), _ask 와 값의 칸이 짝이 맞는지,
//          다른 페이지로 가는 길이 있는 이름인지, 조건 이름이 있는 것인지, 취소 표가 소비자분쟁해결기준보다 손님에게 불리한 날이 없는지(진짜 값과 본보기 값 모두).
// 쓰는 법: node scripts/check-guide.mjs
import { readFileSync } from "node:fs";
import { standardKeep, keepOn } from "../src/_lib/guide.js";
const read = (f) => JSON.parse(readFileSync(`src/_data/${f}`, "utf8"));
const guide = read("guide.json"), terms = read("terms.json"), site = read("site.json"), nav = read("nav.json"), sample = read("sample.json");
const errors = [];
const get = (o, p) => p.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);

// 1. _ask 와 값의 칸
const leaves = (o, pre = "") => Object.entries(o).filter(([k]) => !k.startsWith("_")).flatMap(([k, val]) => (val && typeof val === "object" && !Array.isArray(val) ? leaves(val, pre + k + ".") : [pre + k]));
const paths = new Set(leaves(terms));
for (const p of Object.keys(terms._ask)) if (!paths.has(p)) errors.push(`terms.json: _ask 에 있는 ${p} 칸이 값 쪽에 없음`);
for (const p of paths) if (!terms._ask[p]) errors.push(`terms.json: ${p} 칸을 누구에게 물을지(_ask)가 없음`);
for (const p of leaves(sample.terms)) if (!paths.has(p)) errors.push(`sample.json: terms.${p} 는 terms.json 에 없는 칸`);

// 2. 글 속의 자리, 조건, 길
const ctxOk = (p) => paths.has(p) || p === "schedule.example" || p === "shop.host" || (p.startsWith("store.") && p.slice(6) in site.store) || (p.startsWith("contact.") && p.slice(8) in site.contact);
const FLAGS = new Set(["store", "parcel", "noParcel", "deposit", "noDeposit", "cancel", "cancel24", "contact", "buy", "buyButton", "booking", "phoneBooking"]);
const partKeys = guide.parts.map((p) => p.key);
const pageKeys = new Set([...nav.clothes, ...nav.guide, ...nav.legal].map((i) => i.key).concat(partKeys));
const FRAME_WORDS = new Set(["name", "event", "parcel", "pickup", "back", "n", "keep"]);
function walk(node, where) {
  if (typeof node === "string") {
    if (/[·・‧ㆍ•･∙]/.test(node)) errors.push(`${where}: 가운뎃점`);
    for (const m of node.matchAll(/\{([^}|]+)(\|[a-z]+)?\}/g)) {
      if (where.startsWith("frames")) { if (!FRAME_WORDS.has(m[1])) errors.push(`${where}: 틀에 없는 자리 {${m[1]}}`); }
      else if (!ctxOk(m[1])) errors.push(`${where}: {${m[1]}} 은 terms.json 과 site.json 에 없는 칸`);
      if (m[2] && m[2] !== "|won") errors.push(`${where}: 모르는 꼴 ${m[2]}`);
    }
    return;
  }
  if (Array.isArray(node)) return node.forEach((x, i) => walk(x, `${where}[${i}]`));
  if (node && typeof node === "object") {
    if (node.when && !FLAGS.has(node.when)) errors.push(`${where}: 모르는 조건 '${node.when}'`);
    if (node.to && !pageKeys.has(node.to)) errors.push(`${where}: 없는 페이지 '${node.to}' 로 가는 길`);
    for (const [k, val] of Object.entries(node)) if (!k.startsWith("_")) walk(val, where ? `${where}.${k}` : k);
  }
}
walk(guide, "");
const qIds = guide.faq.groups.flatMap((g) => g.items.map((i) => i.id));
if (new Set(qIds).size !== qIds.length) errors.push("faq: 질문 번호가 겹침");
for (const [ev, ids] of Object.entries(guide.faq.byEvent)) for (const id of ids) if (!qIds.includes(id)) errors.push(`faq.byEvent.${ev}: 없는 질문 ${id}`);

// 3. 취소 표: 0일부터 199일 전까지 날마다 기준과 견준다. 가게가 빼는 비율이 기준보다 큰 날이 하루라도 있으면 걸린다.
for (const [name, rows] of [["terms.json", terms.cancel.rows], ["sample.json", sample.terms.cancel.rows]]) {
  if (!rows || !rows.length) continue;
  for (const r of rows) if (!Number.isInteger(r.minDays) || r.minDays < 0 || typeof r.keep !== "number" || r.keep < 0 || r.keep > 100) errors.push(`${name}: 취소 표의 칸 꼴이 다름 ${JSON.stringify(r)}`);
  if (!rows.some((r) => r.minDays === 0)) errors.push(`${name}: 취소 표에 행사 당일(minDays 0) 칸이 없음`);
  const worse = [];
  for (let d = 0; d < 200; d++) if (keepOn(rows, d) > standardKeep(d)) worse.push(d);
  if (worse.length) errors.push(`${name}: 취소 표가 소비자분쟁해결기준보다 손님에게 불리한 날이 있음(행사 ${worse.slice(0, 8).join(", ")}일 전${worse.length > 8 ? " 등 " + worse.length + "날" : ""})`);
}

if (errors.length) { console.log(`안내 글 검사 실패 ${errors.length}건`); for (const e of errors) console.log("  - " + e); process.exit(1); }
console.log(`안내 글 검사 통과 (대여 규정 칸 ${paths.size}개, 자주 묻는 질문 ${qIds.length}개, 토막 ${partKeys.length}개)`);
