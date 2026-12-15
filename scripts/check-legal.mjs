// 약관 셋의 글(src/_data/legal/)이 값과 서로 맞는지 보는 검사. 화면을 만들기 전에 돈다(npm run check:data).
// 보는 것: 글 속의 {자리}가 terms.json 이나 site.json 에 있는 칸인지, 조건과 표 이름이 있는 것인지, 조 번호가 차례대로이고 가리키는 조가 있는지,
//          대여 약관의 연체와 변상에 '옷값을 넘지 않습니다'가 있는지, 가운뎃점이 없는지, 진짜 값으로는 빈 값이 있는 약관이 서지 않는지, 본보기 값으로는 셋이 다 서는지.
// 쓰는 법: node scripts/check-legal.mjs
import { readFileSync } from "node:fs";
import { buildLegal, LEGAL_KEYS, LEGAL_FLAGS, LEGAL_AUTO, dateKo } from "../src/_lib/legal.js";
const read = (f) => JSON.parse(readFileSync(`src/_data/${f}`, "utf8"));
const terms = read("terms.json"), site = read("site.json"), nav = read("nav.json"), sample = read("sample.json");
const errors = [];
const leaves = (o, pre = "") => Object.entries(o).filter(([k]) => !k.startsWith("_")).flatMap(([k, val]) => (val && typeof val === "object" && !Array.isArray(val) ? leaves(val, pre + k + ".") : [pre + k]));
const paths = new Set(leaves(terms));
const pathOk = (p) => paths.has(p) || p === "doc.effective" || p === "site.name" || p === "site.host" || p === "shop.host" || (p.startsWith("company.") && p.slice(8) in site.company);
const merge = (a, b) => { const out = { ...a }; for (const [k, val] of Object.entries(b)) out[k] = val && typeof val === "object" && !Array.isArray(val) ? merge(a[k] || {}, val) : val; return out; };

const articles = {};
for (const key of LEGAL_KEYS) {
  const doc = read(`legal/${key}.json`);
  if (doc.key !== key) errors.push(`${key}: key 가 파일 이름과 다름`);
  if (!nav.legal.some((i) => i.key === key)) errors.push(`${key}: nav.json 의 legal 에 없음`);
  for (const d of ["effective", "reviewed"]) if (doc[d] !== null && !dateKo(doc[d])) errors.push(`${key}: ${d} 는 2027-01-15 같은 꼴의 날짜이거나 null`);
  for (const p of doc.need || []) if (!pathOk(p)) errors.push(`${key}: need 의 ${p} 는 없는 칸`);
  for (const a of doc.assume || []) if (!pathOk(a.path)) errors.push(`${key}: assume 의 ${a.path} 는 없는 칸`);
  const ids = doc.sections.map((s) => s.id);
  if (new Set(ids).size !== ids.length) errors.push(`${key}: 칸의 id 가 겹침`);
  (function walk(node, where) {
    if (typeof node === "string") {
      if (/[·・‧ㆍ•･∙]/.test(node)) errors.push(`${where}: 가운뎃점`);
      if ((node.match(/\*\*/g) || []).length % 2) errors.push(`${where}: 굵게 표시(**)의 짝이 맞지 않음`);
      if (!where.includes("_note") && !where.includes("recheck") && !where.includes(".why")) for (const m of node.matchAll(/\{([^}|]+)(\|[a-z]+)?\}/g)) {
        if (!pathOk(m[1])) errors.push(`${where}: {${m[1]}} 은 terms.json 과 site.json 에 없는 칸`);
        if (m[2] && m[2] !== "|won") errors.push(`${where}: 모르는 꼴 ${m[2]}`);
      }
      return;
    }
    if (Array.isArray(node)) return node.forEach((x, i) => walk(x, `${where}[${i}]`));
    if (node && typeof node === "object") {
      if (node.when && !LEGAL_FLAGS.includes(node.when)) errors.push(`${where}: 모르는 조건 '${node.when}'`);
      if (node.auto && !LEGAL_AUTO.includes(node.auto)) errors.push(`${where}: 모르는 표 '${node.auto}'`);
      for (const [k, val] of Object.entries(node)) walk(val, `${where}.${k}`);
    }
  })(doc, key);
  // 조 번호(이용약관과 대여 약관): 제1조부터 차례대로
  if (!doc.numbered) {
    doc.sections.forEach((s, i) => { if (!s.title.startsWith(`제${i + 1}조 (`)) errors.push(`${key}: ${i + 1}번째 조의 제목이 '제${i + 1}조 (…)'로 시작하지 않음 (${s.title})`); });
    articles[key] = doc.sections.length;
  }
  if (doc.sections.some((s) => s.when) && !doc.numbered) errors.push(`${key}: 조 번호를 글에 적은 약관에는 조건으로 빠지는 조를 둘 수 없음`);
}
// 가리키는 조가 있는지: '대여 약관 제N조'는 대여 약관에서, 그 밖의 '제N조'는 같은 약관에서 찾는다
for (const key of Object.keys(articles)) {
  const body = JSON.stringify(read(`legal/${key}.json`).sections.map((s) => s.body));
  for (const m of body.matchAll(/(대여 약관 )?제(\d+)조/g)) {
    const target = m[1] ? "rental-terms" : key;
    if (Number(m[2]) < 1 || Number(m[2]) > articles[target]) errors.push(`${key}: 가리키는 ${m[0]} 가 없음`);
  }
}
const rt = read("legal/rental-terms.json");
for (const n of [11, 12]) if (!JSON.stringify(rt.sections[n - 1].body).includes("옷값을 넘지 않습니다")) errors.push(`rental-terms: 제${n}조에 '옷값을 넘지 않습니다'가 없음`);

// 진짜 값: 빈 값이 있는 약관은 서지 않아야 한다. 본보기 값: 셋이 다 서야 한다(화면 검사가 볼 수 있게).
const real = buildLegal({ site, terms, nav });
for (const d of real.docs) if (d.on && (d.missing.length || d.noDate || d.noReview || d.broken.length)) errors.push(`${d.key}: 빈 값이 있는데 페이지가 섬`);
const smp = buildLegal({ site: merge(site, sample.site), terms: merge(terms, sample.terms), nav, sample: true, sampleLegal: sample.legal });
for (const d of smp.docs) {
  if (!d.on) errors.push(`${d.key}: 본보기 값으로도 서지 않음 (빈 자리 ${d.missing.join(", ")}${d.broken.length ? " / 어긋난 것 " + d.broken.map((b) => b.path).join(", ") : ""})`);
  if (/\{[a-zA-Z0-9_.]+(\|won)?\}/.test(JSON.stringify([d.lead, d.sections, d.closing]))) errors.push(`${d.key}: 본보기 값으로 채운 글에 { } 가 남음`);
}
for (const k of LEGAL_KEYS) if (!sample.legal || !sample.legal[k] || !String(sample.legal[k].effective).startsWith("2099")) errors.push(`sample.json: legal.${k} 의 날짜는 한눈에 가짜로 보이게 2099년으로`);

if (errors.length) { console.log(`약관 글 검사 실패 ${errors.length}건`); for (const e of errors) console.log("  - " + e); process.exit(1); }
console.log(`약관 글 검사 통과 (이용약관 ${articles.terms}조, 대여 약관 ${articles["rental-terms"]}조, 처리방침 ${read("legal/privacy.json").sections.length}칸. 지금 서는 약관 ${real.pages.length}개)`);
