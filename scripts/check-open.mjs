// 여는 날 점검. 가족이 줘야 하는 값이 비어 있는 곳을 한 번에 짚는다(docs/설계/전체설계.md 4-4). npm test 에는 들어 있지 않다.
// 지금 돌리면 거의 다 걸린다. 걸린 것의 목록이 곧 '가족에게 받을 것' 목록이다. 뒤의 '정N'은 docs/정할것.md 의 번호.
// 보는 것: 회사 정보와 연락처, 매장, 대여 규정의 값(terms.json), 서지 않은 안내 화면과 답이 없는 질문, 아직 만들지 않은 페이지, 옷마다의 값(check-products.mjs --open).
// 약관 셋(D3b): 빈 값, 시행일, 대표가 읽은 날, 글이 바탕으로 삼은 것과 어긋난 것, 넣기 전에 사람이 다시 볼 줄. 대여하는 옷마다의 '옷값'은 옷마다의 값에서 본다(rent.value).
// 신청서(D4b): 대여 예약 신청 화면이 서지 않는 까닭(src/_lib/apply.js 의 applyStatus).
// 사이트 밖에서 쓰는 글(D5b): 매장용 대여 확인서와 카페24 에 넣을 글을 뽑을 수 있는지(src/_lib/handout.js).
// 쓰는 법: npm run check:open   (걸린 것이 있으면 종료 코드 2)
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { buildCatalog } from "../src/_lib/catalog.js";
import { buildGuide } from "../src/_lib/guide.js";
import { buildLegal } from "../src/_lib/legal.js";
import { applyStatus } from "../src/_lib/apply.js";
import { buildHandout } from "../src/_lib/handout.js";
const read = (f) => JSON.parse(readFileSync(`src/_data/${f}`, "utf8"));
const site = read("site.json"), terms = read("terms.json"), nav = read("nav.json"), guideText = read("guide.json");
const groups = [];
const group = (title, items) => { if (items.length) groups.push([title, items]); };
const empty = (x) => x === null || x === undefined || x === "" || (Array.isArray(x) && !x.length);
const get = (o, p) => p.split(".").reduce((x, k) => (x == null ? undefined : x[k]), o);

// 1. 맨 아래의 사업자 정보(법과표기.md 1번)와 연락처
const C = { ceo: "대표자 이름", address: "사업장 주소", phone: "전화번호", email: "메일 주소", bizNo: "사업자등록번호", mailOrder: "통신판매업 신고번호와 신고 받은 기관", hosting: "호스팅 서비스 회사 이름" };
group("회사 정보 (맨 아래에 적는 것. 사업자등록증 글자 그대로. 정9, 정28)", Object.entries(C).filter(([k]) => empty(site.company[k])).map(([, label]) => label));
const contact = [];
if (empty(site.contact.phone) && empty(site.contact.kakaoUrl)) contact.push("손님이 물어볼 곳이 하나도 없음: 전화번호(정28)나 카카오톡 채널 주소(정3)");
else { if (empty(site.contact.phone)) contact.push("전화번호 (정28. 없어도 되지만 아래 띠에서 빠짐)"); if (empty(site.contact.kakaoUrl)) contact.push("카카오톡 채널 주소 (정3. 없어도 되지만 아래 띠에서 빠짐)"); }
if (empty(site.contact.hours)) contact.push("전화와 카카오톡을 받는 시간 (정4)");
group("연락처", contact);

// 2. 매장
const S = { address: "매장 주소 (정4)", hours: "여는 요일과 시간, 예약제인지 (정4)", closed: "쉬는 날 (정4)", bookingUrl: "네이버 예약 주소 (없으면 전화로 예약. 정14)", mapUrl: "지도 주소 (네이버 지도의 공유 주소)", parking: "주차 안내", stroller: "유모차로 들어오는 길", photos: "진짜 매장 사진 (정10)" };
const store = Object.entries(S).filter(([k]) => empty(site.store[k])).map(([, label]) => label);
if (!site.store.open) store.unshift("매장이 문을 열었다는 표시(site.json 의 store.open. 정41)");
group("매장 (주소와 시간이 와야 '매장 피팅 예약' 화면과 홈의 매장 칸이 생김)", store);

// 3. 대여 규정의 값
const need = Object.entries(terms._ask).filter(([p]) => {
  const val = get(terms, p);
  if (p.startsWith("deposit.") && p !== "deposit.on") return terms.deposit.on === true && empty(val); // 보증금을 받을 때만 묻는다
  if (p === "answers.hanbok") return false; // 답을 올리지 않아도 되는 질문(정44)
  if (p === "privacy.smsCo") return terms.privacy.sms === true && empty(val); // 문자 발송 회사를 쓸 때만
  if (p.startsWith("privacy.overseas") && p !== "privacy.overseas") return terms.privacy.overseas === true && empty(val); // 장부를 구글에 둘 때만
  return empty(val);
});
const forLegal = ([p]) => p.startsWith("contract.") || p.startsWith("privacy.");
const askLine = ([p, [label, n]]) => `${label} (정${n}) ← ${p}`;
group("대여 규정의 값 (src/_data/terms.json. 운영방침초안.md 6번 표에 답하면 채워짐)", need.filter((x) => !forLegal(x)).map(askLine));
group("약관에 적을 값 (src/_data/terms.json 의 contract 와 privacy. 약관초안.md 3-3, 4-4)", need.filter(forLegal).map(askLine));

// 3-2. 약관 셋: 값이 다 차고, 시행일과 대표가 읽은 날이 있어야 페이지가 생긴다
const legal = buildLegal({ site, terms, nav });
const legalItems = [];
for (const d of legal.docs) {
  if (d.on) continue;
  const why = [];
  if (d.missing.length) why.push(`빈 값 ${d.missing.length}곳(${d.missing.join(", ")})`);
  if (d.noDate) why.push("시행일이 없음(정8)");
  if (d.noReview) why.push("대표가 읽고 좋다고 한 날이 없음(정80)");
  legalItems.push(`'${d.name}' 화면(${d.url})이 생기지 않음: ${why.join(" / ")} ← src/_data/legal/${d.key}.json`);
  for (const b of d.broken) legalItems.push(`  '${d.name}'의 글을 고쳐야 함: ${b.why}`);
  for (const r of d.recheck) legalItems.push(`  넣기 전에 사람이 볼 것: ${r}`);
}
if (legalItems.length) legalItems.push("세 글을 법무사나 변호사에게 보였는지(Claude 는 법률 전문가가 아님. 약관초안.md 맨 위)");
group("약관 셋 (이용약관, 대여 약관, 개인정보처리방침)", legalItems);

// 3-3. 사이트 밖에서 쓰는 글(D5b): 매장용 대여 확인서와 카페24 에 넣을 글. 까닭은 위 칸들과 겹쳐서 수만 적는다(낱낱은 npm run handout)
const handout = buildHandout({ site, terms, legal });
group("매장용 대여 확인서와 카페24 에 넣을 글 (값이 차면 npm run handout 으로 뽑음. 넣을글과확인서.md)", [handout.slip, ...handout.shop.parts].filter((x) => !x.on).map((x) => `'${x.title || handout.slip.file}': 아직 뽑을 수 없음(까닭 ${x.why.length}가지)`));

// 4. 서지 않은 화면, 답이 없는 질문
const cat = buildCatalog(false);
const g = buildGuide({ sample: false, site, terms, nav, standingClothes: new Set(cat.standing), categoryLists: cat.categoryLists, anyBuy: cat.products.some((p) => p.buyOn), anyBuyButton: cat.products.some((p) => p.buyUrl && !p.soon) });
const pages = [];
for (const p of g.parts) if (!p.on) pages.push(`'${p.title}' 화면(${p.url}): 글이 든 칸이 모자라 생기지 않음`);
if (!g.store.on) pages.push("'매장 피팅 예약' 화면(/store/): 매장 값이 없어 생기지 않음");
if (!g.faq.on) pages.push("'자주 묻는 질문' 화면(/faq/): 답이 있는 질문이 모자라 생기지 않음");
const sectionIds = (list) => new Set(list.map((s) => s.id));
const have = sectionIds(g.rental.sections);
for (const s of guideText.rental.sections) if (!have.has(s.id) && s.kind !== "ask") pages.push(`대여 안내의 '${s.title}' 칸: 값이 없어 빠져 있음`);
const answered = new Set(g.faq.groups.flatMap((gr) => gr.items.map((i) => i.id)));
const unanswered = guideText.faq.groups.flatMap((gr) => gr.items).filter((i) => !answered.has(i.id) && i.id !== "q25");
if (unanswered.length) pages.push(`자주 묻는 질문 가운데 답이 없어 올리지 않은 것 ${unanswered.length}개: ${unanswered.map((i) => i.q).join(" / ")}`);
for (const i of [...nav.guide, ...nav.flow]) if (!(i.key in g.computed) && !i.ready) pages.push(`'${i.name}' 화면(${i.url}): 아직 만들지 않음`);
const ap = applyStatus({ nav, products: cat.products, site, legal, terms, endpoint: (process.env.RESERVE_ENDPOINT || "").trim() });
for (const w of ap.why) pages.push(`'대여 예약 신청' 화면(/apply/)이 생기지 않음: ${w}`);
group("아직 없는 화면과 빠져 있는 칸", pages);

// 5. 여는 날에 바꾸는 설정
const setup = [];
if (!site.photoConsentOn) setup.push("모델 사진을 써도 된다는 확인을 받은 날(site.json 의 photoConsentOn. 정13)");
if (!site.indexable) setup.push("검색에 알리기(site.json 의 indexable. 여는 날에 true 로. 검색준비.md 9번)");
if (!(process.env.RESERVE_ENDPOINT || "").trim()) setup.push("신청 받는 주소(빌드 변수 RESERVE_ENDPOINT. 저장소에 적지 않음. 없으면 신청서가 '복사해 보내기'로만 돎. 정81)");
group("여는 날에 바꾸는 설정", setup);

let count = 0;
console.log("여는 날 점검 — 비어 있는 것");
for (const [title, items] of groups) { console.log(`\n[${title}] ${items.length}건`); for (const i of items) { console.log("  - " + i); count++; } }

// 6. 옷마다의 값
console.log("\n[옷마다의 값]");
const r = spawnSync("node", ["scripts/check-products.mjs", "--open"], { encoding: "utf8" });
const out = r.stdout.split("\n");
const from = out.findIndex((l) => l.includes("여는 날 점검"));
console.log(out.slice(from < 0 ? 0 : from).join("\n").trim());
console.log(`\n합계: 옷 말고 ${count}건${r.status ? ", 옷은 위와 같음" : ""}. ${count || r.status ? "아직 열 수 없어요." : "비어 있는 것이 없어요."}`);
process.exit(count || r.status ? 2 : 0);
