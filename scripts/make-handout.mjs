// 사이트 밖에서 쓰는 글 두 가지를 값에서 뽑는다(D5b. docs/설계/넣을글과확인서.md).
//   ① 매장용 한 장 대여 확인서: 대여확인서.html 과 대여확인서.pdf (A4 한 장. 두 장을 뽑아 손님과 한 장씩)
//   ② 코디업 카페24 쇼핑몰에 대표가 붙여 넣을 글: 카페24에넣을글.txt
// 값은 src/_data/site.json, terms.json, 약관 데이터에서 오고 글은 src/_data/handout.json, 셈은 src/_lib/handout.js.
// 값이 비어 있으면 그 글은 뽑지 않고 무엇이 비었는지만 알린다. 값을 지어 채우지 않는다.
// 쓰는 법: npm run handout            → _handout/ (진짜 값. 저장소에 올리지 않음)
//         npm run handout -- --sample → _handout_sample/ (본보기 값으로 꼴만 봄. 손님에게 주지 않음)
//         --shot 파일.png 를 붙이면 확인서의 그림도 남긴다.
// 카페24 에 들어가거나 고치지 않는다. 뽑은 글을 넣는 것은 대표가 한다.
import { mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import v from "../src/_data/v.js";
import { buildHandout } from "../src/_lib/handout.js";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const bold = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");

// 확인서 한 장. 뽑아서 쓰는 종이라 바탕은 흰색, 글자는 검정에 가까운 갈색, 금색은 줄에만.
export function slipHtml(slip, sample) {
  const field = (f) => `<div class="f${f.wide ? " wide" : ""}${f.strong ? " strong" : ""}"><span class="k">${esc(f.k)}</span><span class="line"></span>${f.unit ? `<span class="u">${esc(f.unit)}</span>` : ""}</div>`;
  const rule = (r) => `<li>${bold(r.t)}${r.table ? `<table><thead><tr>${r.table.cols.map((c) => `<th scope="col">${esc(c)}</th>`).join("")}</tr></thead><tbody>${r.table.rows.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : ""}</li>`;
  const s = slip.sign;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(slip.title)}</title>
<style>
@page { size: A4; margin: 13mm 15mm; }
* { box-sizing: border-box; }
html { font-family: Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", sans-serif; color: #2A1A10; background: #fff; }
body { margin: 0 auto; padding: 16px; max-width: 180mm; font-size: 10.5pt; line-height: 1.5; word-break: keep-all; overflow-wrap: anywhere; }
h1 { margin: 0 0 6px; padding-bottom: 6px; font-size: 16pt; border-bottom: 1.5px solid #D9A21B; }
.sample { margin: 0 0 8px; padding: 6px 10px; border: 2px dashed #2A1A10; font-weight: 700; }
.fields { display: grid; grid-template-columns: 1fr 1fr; gap: 9px 18px; margin: 12px 0 4px; }
.f { display: flex; align-items: flex-end; gap: 6px; min-height: 22px; }
.f.wide { grid-column: 1 / -1; }
.f .k { white-space: nowrap; }
.f.strong .k { font-weight: 700; }
.f .line { flex: 1; border-bottom: 1px solid #2A1A10; min-width: 40px; height: 1px; }
.note { margin: 4px 0 0; font-size: 9pt; }
ol { margin: 10px 0 0; padding-left: 20px; }
li { margin: 0 0 5px; }
table { width: 100%; margin: 5px 0 2px; border-collapse: collapse; font-size: 9.5pt; }
th, td { padding: 3px 8px; border: 1px solid #6A5142; text-align: left; vertical-align: top; }
th { background: #F4F2F0; font-weight: 700; }
.sign { margin-top: 12px; padding-top: 10px; border-top: 1px solid #6A5142; break-inside: avoid; }
.sign p { margin: 0 0 10px; font-weight: 700; }
.sign .fields { grid-template-columns: 1fr 1fr; margin: 0; }
.small { margin: 10px 0 0; font-size: 8.5pt; line-height: 1.45; }
.small p { margin: 0; }
.company { margin-top: 8px; padding-top: 6px; border-top: 1.5px solid #D9A21B; font-size: 8.5pt; }
@media print { body { padding: 0; max-width: none; } }
</style>
</head>
<body>
${sample ? `<p class="sample">${esc(slip.sample)}</p>\n` : ""}<h1>${esc(slip.title)}</h1>
<div class="fields">${slip.fields.map(field).join("")}</div>
<p class="note">${esc(slip.fieldsNote)}</p>
<ol>
${slip.rules.map(rule).join("\n")}
</ol>
<div class="sign">
<p>${esc(s.lead)}</p>
<div class="fields">${[{ k: s.date }, { k: s.name, unit: s.sig }, { k: s.phone, wide: true }].map(field).join("")}</div>
</div>
<div class="small">
${slip.privacy.map((l) => `<p>${esc(l)}</p>`).join("\n")}
<p>${esc(slip.copies)}</p>
</div>
<p class="company">${esc(slip.company)}</p>
</body>
</html>
`;
}

export function shopText(shop, sample) {
  const bar = "=".repeat(40);
  const out = [];
  if (sample) out.push(shop.sample, "");
  out.push(shop.title, "", ...shop.lead.map((l) => `- ${l}`));
  for (const p of shop.parts.filter((x) => x.on)) out.push("", bar, p.title, `${shop.whereLabel}: ${p.where}`, bar, p.text);
  const not = shop.parts.filter((x) => !x.on);
  if (not.length) {
    out.push("", bar, shop.notYet, bar);
    for (const p of not) out.push(p.title, ...p.why.map((w) => `  - ${w}`));
  }
  return out.join("\n") + "\n";
}

// PDF 의 쪽 수(확인서는 한 장이어야 한다)
const pdfPages = (buf) => (buf.toString("latin1").match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;

// tweak: 검사가 값을 일부러 비워 볼 때 쓴다(틀이 읽는 값 묶음을 받아 고침)
export async function makeHandout({ sample = false, outDir, shot = null, tweak = null, quiet = false } = {}) {
  const before = process.env.FORMAL_SAMPLE;
  if (sample) process.env.FORMAL_SAMPLE = "1"; else delete process.env.FORMAL_SAMPLE;
  let data;
  try { data = v(); } finally { if (before === undefined) delete process.env.FORMAL_SAMPLE; else process.env.FORMAL_SAMPLE = before; }
  if (tweak) tweak(data);
  const h = buildHandout({ site: data.site, terms: data.terms, legal: data.legal });
  const dir = outDir || (sample ? "_handout_sample" : "_handout");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const say = (m) => { if (!quiet) console.log(m); };
  const made = [];
  let pages = null;

  say(`넣을 글과 확인서 뽑기 (${sample ? "본보기 값. 손님에게 주지 않음" : "진짜 값"}) → ${dir}/`);
  if (h.slip.on) {
    const htmlFile = join(dir, `${h.slip.file}.html`);
    writeFileSync(htmlFile, slipHtml(h.slip, sample));
    made.push(htmlFile);
    const { chromium } = await import("playwright");
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 794, height: 1123 } });
      await page.goto(pathToFileURL(resolve(htmlFile)).href);
      const pdfFile = join(dir, `${h.slip.file}.pdf`);
      await page.pdf({ path: pdfFile, format: "A4", preferCSSPageSize: true, printBackground: true });
      pages = pdfPages(readFileSync(pdfFile));
      made.push(pdfFile);
      if (shot) await page.screenshot({ path: shot, fullPage: true });
    } finally { await browser.close(); }
    say(`  ✔ 대여 확인서: ${h.slip.file}.html, ${h.slip.file}.pdf (${pages}쪽)`);
    if (pages !== 1) say(`  ✘ 확인서가 한 장에 들어가지 않아요(${pages}쪽). 글을 줄이거나 src/_data/handout.json 을 고쳐야 해요.`);
  } else {
    say("  - 대여 확인서: 아직 뽑을 수 없어요");
    for (const w of h.slip.why) say(`      ${w}`);
  }
  if (h.shop.on) {
    const file = join(dir, `${h.shop.file}.txt`);
    writeFileSync(file, shopText(h.shop, sample));
    made.push(file);
  }
  for (const p of h.shop.parts) {
    if (p.on) say(`  ✔ 카페24 에 넣을 글 '${p.title}': ${h.shop.file}.txt`);
    else { say(`  - 카페24 에 넣을 글 '${p.title}': 아직 뽑을 수 없어요`); for (const w of p.why) say(`      ${w}`); }
  }
  const whole = h.slip.on && h.shop.parts.every((p) => p.on);
  say(whole ? "모두 뽑았어요." : "빈 값이 채워지면 다시 돌려 주세요(무엇을 누구에게 물을지는 npm run check:open).");
  return { handout: h, dir, made, pages, whole };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const shotAt = args.indexOf("--shot");
  const r = await makeHandout({ sample: args.includes("--sample"), shot: shotAt >= 0 ? args[shotAt + 1] : null });
  process.exit(r.pages !== null && r.pages !== 1 ? 1 : 0);
}
