// 넣을 글과 확인서를 뽑는 도구(scripts/make-handout.mjs)의 검사. npm test 에 들어 있다.
// 보는 것: ① 진짜 값으로 돌렸을 때 값이 빈 글은 뽑히지 않고 까닭이 나오는지(뽑힌 글이 있으면 그 글자도 봄)
//          ② 본보기 값으로는 다 뽑히고, 확인서가 A4 한 장이고, 휴대폰 폭에서 옆으로 밀리지 않는지
//          ③ 값을 하나 비우거나 약관이 서지 않으면 그 글만 멈추는지(줄을 빼고 내보내지 않는지)
//          ④ 확인서의 줄이 가리키는 조가 대여 약관에 있는지, 취소 표가 대여 규정의 표와 같은 줄 수인지
// 바깥으로 나가지 않는다. 카페24 를 열지 않는다.
import { existsSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { makeHandout } from "./make-handout.mjs";

const errors = [];
let passed = 0;
const ok = (cond, msg) => { if (cond) passed++; else errors.push(msg); };
const read = (f) => JSON.parse(readFileSync(`src/_data/${f}`, "utf8"));
const tmp = mkdtempSync(join(tmpdir(), "formal-handout-"));
const dirOf = (n) => join(tmp, n);

// 뽑힌 글에 있으면 안 되는 것(scripts/check-site.mjs 의 규칙 가운데 글에 해당하는 것)
const RULES = [
  [/[·・‧ㆍ•･∙]/, "가운뎃점"],
  [/\{[^}\n]{0,60}\}|\*\*/, "채우지 않은 자리나 굵게 표시가 그대로"],
  [/undefined|\[object Object\]|NaN|\bnull\b/, "빈 값이 그대로 찍힘"],
  [/휴먼 ?3D|휴먼쓰리디|스쿨코러스|schoolchorus|1600-?2852|6442-?1386|a0a0qq|mjpartner|366-?12-?00674|2020-경기하남-0730|(?<![a-z])mamikids\.com/i, "휴먼3D(마미키즈, 스쿨코러스)의 정보"],
  [/국내 ?(제작|생산)|렌탈|렌트|고객님/, "쓰지 않기로 한 말"],
  [/아이 ?이름|생년월일|주민등록/, "받지 않기로 한 것을 적는 칸"],
];
const visible = (html) => html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
function textRules(name, text, sample) {
  for (const [re, what] of RULES) { const m = re.exec(text); ok(!m, `${name}: ${what} ('${m && m[0]}')`); }
  if (!sample) ok(!/본보기|example\.invalid|000-0000/.test(text), `${name}: 진짜 글에 본보기 값이 섞임`);
}
function filesMatch(name, r) {
  const h = r.handout;
  const slipFile = join(r.dir, `${h.slip.file}.html`), pdf = join(r.dir, `${h.slip.file}.pdf`), txt = join(r.dir, `${h.shop.file}.txt`);
  ok(h.slip.on === !h.slip.why.length, `${name}: 확인서가 서는지와 까닭의 수가 어긋남`);
  ok(existsSync(slipFile) === h.slip.on && existsSync(pdf) === h.slip.on, `${name}: 확인서 파일이 ${h.slip.on ? "없음" : "뽑히면 안 되는데 있음"}`);
  for (const p of h.shop.parts) ok(p.on === !p.why.length, `${name}: 넣을 글 '${p.title}'이 서는지와 까닭의 수가 어긋남`);
  ok(existsSync(txt) === h.shop.parts.some((p) => p.on), `${name}: 넣을 글 파일이 있어야 하는지와 어긋남`);
  if (existsSync(txt)) {
    const t = readFileSync(txt, "utf8");
    for (const p of h.shop.parts) {
      if (p.on) ok(t.includes(p.text), `${name}: 넣을 글 파일에 '${p.title}'의 글이 없음`);
      else ok(p.why.every((w) => t.includes(w)) && !t.includes(`${h.shop.whereLabel}: ${p.where}`), `${name}: 뽑지 못한 '${p.title}'의 까닭이 파일에 없거나 글이 들어감`);
    }
  }
  return { slipFile, pdf, txt };
}

try {
  // ① 진짜 값
  const real = await makeHandout({ outDir: dirOf("real"), quiet: true });
  const rf = filesMatch("진짜", real);
  if (real.handout.slip.on) { textRules("진짜 확인서", visible(readFileSync(rf.slipFile, "utf8")), false); ok(real.pages === 1, `진짜 확인서가 ${real.pages}쪽(한 장이어야 함)`); }
  if (existsSync(rf.txt)) textRules("진짜 넣을 글", readFileSync(rf.txt, "utf8"), false);
  const rentalDoc = read("legal/rental-terms.json");
  if (!rentalDoc.reviewed) ok(!real.handout.slip.on && !real.handout.shop.parts.find((p) => p.key === "rental").on, "대표가 대여 약관을 읽고 좋다고 한 날이 없는데 확인서나 대여 요약이 뽑힘");

  // ② 본보기 값
  const smp = await makeHandout({ sample: true, outDir: dirOf("sample"), quiet: true });
  const sf = filesMatch("본보기", smp);
  const sampleTerms = read("sample.json").terms;
  ok(smp.whole, "본보기 값인데 다 뽑히지 않음: " + [smp.handout.slip, ...smp.handout.shop.parts].flatMap((x) => x.why).join(" / "));
  ok(smp.pages === 1, `본보기 확인서가 ${smp.pages}쪽(한 장이어야 함)`);
  if (smp.handout.slip.on) {
    const html = readFileSync(sf.slipFile, "utf8");
    const text = visible(html);
    textRules("본보기 확인서", text, true);
    ok(text.includes(smp.handout.slip.sample), "본보기 확인서에 '본보기입니다' 줄이 없음");
    ok(text.includes("11,110원"), "본보기 확인서에 본보기 금액이 찍히지 않음");
    ok((html.match(/<tbody>[\s\S]*?<\/tbody>/)?.[0].match(/<tr>/g) || []).length === sampleTerms.cancel.rows.length, "확인서의 취소 표 줄 수가 대여 규정의 취소 표와 다름");
    ok(html.includes("www.mamikidsformal.com/rental-terms/") && html.includes("www.mamikidsformal.com/privacy/"), "확인서에 약관과 처리방침의 주소가 없음");
    ok((html.match(/<li>/g) || []).length === smp.handout.slip.rules.length, "확인서의 줄 수가 데이터와 다름");
    // 휴대폰으로 열어 봐도 옆으로 밀리지 않는지, 넓은 화면에서 글자가 겹치지 않는지
    const browser = await chromium.launch();
    try {
      for (const width of [390, 1440]) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        await page.goto(pathToFileURL(resolve(sf.slipFile)).href);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        ok(over <= 0, `본보기 확인서: ${width} 폭에서 옆으로 ${over}px 밀림`);
        const spill = await page.evaluate(() => [...document.querySelectorAll("li, td, th, p, h1, .k")].filter((e) => e.scrollWidth > e.clientWidth + 1).length);
        ok(spill === 0, `본보기 확인서: ${width} 폭에서 칸 밖으로 넘친 글자 ${spill}곳`);
        await page.close();
      }
    } finally { await browser.close(); }
  }
  if (existsSync(sf.txt)) {
    const t = readFileSync(sf.txt, "utf8");
    textRules("본보기 넣을 글", t, true);
    ok(t.startsWith(smp.handout.shop.sample), "본보기 넣을 글의 첫 줄이 '본보기입니다'가 아님");
    ok(t.includes("Google LLC") && t.includes("본보기 나라"), "본보기 넣을 글에 처리방침의 나라 밖 칸이 없음");
    ok(!t.includes(smp.handout.shop.notYet), "본보기 넣을 글에 '아직 뽑지 못한 것'이 있음");
  }

  // ③ 값을 하나 비우면 그 값을 쓰는 글만 멈춘다
  const cut = await makeHandout({ sample: true, outDir: dirOf("cut"), quiet: true, tweak: (d) => { d.terms.late.perDay = null; } });
  filesMatch("값 하나를 비움", cut);
  const part = (r, key) => r.handout.shop.parts.find((p) => p.key === key);
  ok(!cut.handout.slip.on && cut.handout.slip.why.some((w) => w.includes("late.perDay")), "늦은 날의 금액을 비웠는데 확인서가 뽑히거나 까닭에 그 값이 없음");
  ok(!part(cut, "rental").on && !part(cut, "compare").on, "늦은 날의 금액을 비웠는데 대여 요약이나 견줄 것이 뽑힘");
  ok(part(cut, "company").on && part(cut, "privacy").on, "늦은 날의 금액과 상관없는 글(사업자 정보, 처리방침 칸)이 함께 멈춤");
  // 약관이 서지 않으면(대표가 읽은 날이 없음) 그 약관에 기대는 글이 멈춘다
  const noReview = await makeHandout({ sample: true, outDir: dirOf("noreview"), quiet: true, tweak: (d) => { const doc = d.legal.docs.find((x) => x.key === "rental-terms"); doc.on = false; doc.noReview = true; } });
  filesMatch("대여 약관이 서지 않음", noReview);
  ok(!noReview.handout.slip.on && !part(noReview, "rental").on && !part(noReview, "compare").on, "대여 약관이 서지 않았는데 확인서, 대여 요약, 견줄 것 가운데 뽑힌 것이 있음");
  ok(part(noReview, "company").on && part(noReview, "privacy").on, "대여 약관과 상관없는 글이 함께 멈춤");
  const noPrivacy = await makeHandout({ sample: true, outDir: dirOf("noprivacy"), quiet: true, tweak: (d) => { const doc = d.legal.docs.find((x) => x.key === "privacy"); doc.on = false; doc.noDate = true; } });
  ok(!noPrivacy.handout.slip.on && !part(noPrivacy, "privacy").on && part(noPrivacy, "rental").on, "처리방침이 서지 않았을 때 멈추는 글이 틀림(확인서와 처리방침 칸만 멈춰야 함)");
  // 택배 대여를 하지 않으면 택배비 칸이 없다
  const noParcel = await makeHandout({ sample: true, outDir: dirOf("noparcel"), quiet: true, tweak: (d) => { d.terms.delivery.parcel = false; } });
  ok(!noParcel.handout.slip.fields.some((f) => f.k.includes("택배")), "택배 대여를 하지 않는데 확인서에 택배비 칸이 있음");

  // ④ 글이 기대는 약관과 맞는지
  const H = read("handout.json");
  const titles = rentalDoc.sections.map((s) => s.title);
  for (const r of H.slip.rules) if (/^제\d+조$/.test(r.from)) ok(titles.some((t) => t.startsWith(r.from + " ")), `확인서의 줄이 가리키는 ${r.from}가 대여 약관에 없음`);
  for (const m of JSON.stringify(H.slip.rules).matchAll(/대여 약관 (제\d+조)/g)) ok(titles.some((t) => t.startsWith(m[1] + " ")), `확인서 글 속의 ${m[1]}가 대여 약관에 없음`);
  const refund = H.shop.parts.find((p) => p.key === "compare").rows.find(([k]) => k.includes("기한"))[1];
  ok(/3영업일/.test(refund) && JSON.stringify(rentalDoc.sections.find((s) => s.id === "a16")).includes("3영업일"), "돈을 돌려주는 기한(3영업일)이 대여 약관 제16조와 다름");
  const privacyDoc = read("legal/privacy.json");
  for (const id of H.shop.parts.find((p) => p.key === "privacy").sections) ok(privacyDoc.sections.some((s) => s.id === id), `넣을 글이 찾는 처리방침의 칸 '${id}'가 없음`);
  const store = JSON.stringify(privacyDoc.sections.find((s) => s.id === "collect")).match(/"매장에서 대여 계약","cells":\["([^"]+)"/);
  ok(store && ["보호자 이름", "휴대폰 번호", "행사일", "옷과 호수"].every((x) => store[1].includes(x)) && [H.slip.sign.name, H.slip.sign.phone].every((k) => store[1].includes(k)), "확인서가 받는 것(보호자 이름, 휴대폰 번호)이 처리방침의 '매장에서 대여 계약' 칸과 다름");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

if (errors.length) {
  console.error(`넣을 글과 확인서 검사: ${errors.length}곳에서 걸림 (통과 ${passed})`);
  for (const e of errors) console.error("  ✘ " + e);
  process.exit(1);
}
console.log(`넣을 글과 확인서 검사 통과 (${passed}줄: 진짜 값, 본보기 값, 값을 비운 경우 넷, 약관과 맞는지)`);
