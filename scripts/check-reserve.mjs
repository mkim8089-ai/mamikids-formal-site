// 예약 신청을 받는 장치(apps-script/reserve-intake.gs)의 검사. 사용: node scripts/check-reserve.mjs (npm test 에 들어 있음)
// 구글을 흉내 낸 가짜(scripts/lib/fake-gas.mjs)를 붙여 코드를 그대로 돌려 본다. 진짜 구글에는 아무것도 보내지 않는다.
// 장부의 수식은 작은 계산기(scripts/lib/mini-sheet.mjs)로 셈해 본다. 구글 시트가 아니라서,
// 이 검사가 통과해도 진짜 시트에서 한 번은 봐야 한다(apps-script/README.md 의 '처음 시험').
import { readFileSync } from "node:fs";
import { fakeWorld } from "./lib/fake-gas.mjs";
import { miniSheet } from "./lib/mini-sheet.mjs";

let pass = 0; const errors = [];
const say = (ok, what) => { if (ok) pass++; else errors.push(what); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const PROPS = { SHEET_ID: "sheet-1", NOTIFY_EMAIL: "a@example.com, b@example.com" };
const NOW = Date.parse("2026-12-17T10:00:00+09:00");
const iso = (ms) => new Date(ms).toISOString();

// 홈페이지의 신청서(src/js/apply.js 의 payloadOf)가 보내는 꼴과 같은 신청
const apply = (over = {}) => ({
  type: "apply", v: 1, no: "F261217-AB2C",
  items: [
    { id: "d08", name: "본보기 드레스", color: "iv", colorName: "아이보리", size: "5", sizeName: "5호", height: "110", weight: "18", foot: "" },
    { id: "s01", name: "본보기 구두", color: "", colorName: "", size: "", sizeName: "", height: "", weight: "", foot: "130" },
  ],
  eventDate: "2027-01-23", method: "parcel", address: "본보기시 본보기로 1", name: "본보기 보호자", phone: "01000000000",
  message: "행사가 오후예요", source: "네이버 검색", ad: false, confirmedAt: iso(NOW - 5000), docs: { privacy: "2027-01-01", rental: "2027-01-01" },
  openedAt: iso(NOW - 120000), sentAt: iso(NOW - 4000), page: "https://www.example.invalid/apply/?item=d08", hp: "", ...over,
});
const request = (over = {}) => ({ type: "request", v: 1, what: "cancel", no: "F261217-AB2C", last4: "0000", detail: "", sentAt: iso(NOW), page: "https://www.example.invalid/rental/after/", hp: "", ...over });
const OK = { ok: true };

// 1. 살아 있는지, 틀 만들기
{
  const w = fakeWorld({ props: PROPS, now: NOW });
  say(same(w.get(), { ok: true, service: "formal-reserve" }), "주소를 열면 살아 있다는 것만 알려 줌");
  w.run("setup");
  say(same(w.book.order, ["오늘", "신청", "요청", "실물", "설정"]), `setup: 장 다섯이 생기고 '오늘'이 맨 앞 (${w.book.order.join(", ")})`);
  say(w.book.timeZone === "Asia/Seoul", "setup: 시트의 시간대를 한국으로");
  const head = w.sheet("신청").rows()[0];
  say(head.length === 31 && new Set(head).size === 31 && head[0] === "신청 번호", `setup: 신청 장의 칸 31개 (${head.length})`);
  say(!head.slice(0, 9).some((h) => /이름|휴대폰|주소|키|몸무게|발/.test(h)), "'오늘' 장이 보여 주는 앞의 아홉 칸에 손님의 이름, 연락처, 치수가 없음");
  const set = w.sheet("설정").rows();
  say(set.length === 6 && set.slice(1).every((r) => r[0] && (r[1] === "" || r[1] == null)), "setup: 설정 장의 숫자 다섯 칸은 비어 있음(값을 지어 적지 않음)");
  say(w.sheet("신청").rules.length === 2 && w.sheet("신청").validations.length === 1 && w.sheet("실물").validations.length === 2, "setup: 겹침과 취소의 색, 상태를 고르는 칸");
  const today = w.sheet("오늘");
  const m = miniSheet({});
  let parsed = 0; for (const f of today.formulas) { try { parseToday(f.f); parsed++; } catch (e) { errors.push("오늘 장의 수식: " + e.message); } }
  say(today.formulas.length === 12 && parsed === 12, `setup: 오늘 장의 묶음 여섯(제목과 목록의 수식 12개의 괄호와 따옴표가 맞음. ${parsed})`);
  say(today.formulas.every((f) => !/\$[J-Z]\$2:\$[J-Z]\b.*FILTER\('신청'!\$A\$2:\$[J-Z]/.test(f.f)) && today.formulas.filter((f) => f.f.includes("FILTER('신청'!$A$2:$I,")).length === 5, "오늘 장은 신청 장의 A 부터 I 까지만 보여 줌");
  const before = JSON.stringify([...w.book.sheets.values()].map((s) => s.rows()));
  w.run("setup");
  say(before === JSON.stringify([...w.book.sheets.values()].map((s) => s.rows())) && w.book.order.length === 5, "setup 을 두 번 돌려도 장과 줄이 늘지 않음");
  void m;
}
// 오늘 장의 수식은 셈하지 않고 꼴만 본다: 괄호와 따옴표의 짝, 가리키는 장의 이름
function parseToday(f) {
  let depth = 0, inStr = false;
  for (const ch of f) { if (ch === '"') inStr = !inStr; else if (!inStr && ch === "(") depth++; else if (!inStr && ch === ")") { depth--; if (depth < 0) throw new Error("닫는 괄호가 많음: " + f); } }
  if (depth !== 0 || inStr) throw new Error("괄호나 따옴표의 짝이 맞지 않음: " + f);
  for (const m of f.matchAll(/'([^']+)'!/g)) if (!["신청", "요청"].includes(m[1])) throw new Error("모르는 장을 가리킴: " + m[1]);
}

// 2. 신청 한 건(옷 두 벌)
{
  const w = fakeWorld({ props: PROPS, now: NOW });
  const res = w.post(apply());
  const rows = w.table("신청");
  say(same(res, OK), `신청: 답은 받았다는 것뿐 (${JSON.stringify(res)})`);
  say(rows.length === 2 && rows.every((r) => r["신청 번호"] === "F261217-AB2C" && r["상태"] === "신청" && r["받는 방법"] === "택배" && r["받은 때"] === "2026-12-17 10:00"), `신청: 옷 한 벌마다 한 줄 (${rows.length}줄)`);
  say(rows[0]["옷"] === "본보기 드레스" && rows[0]["색"] === "아이보리" && rows[0]["호수"] === "5호" && rows[0]["키"] === "110" && rows[0]["몸무게"] === "18" && rows[0]["옷 번호"] === "d08" && rows[0]["몇 벌 가운데"] === "1/2" && rows[1]["발 길이"] === "130" && rows[1]["몇 벌 가운데"] === "2/2", "신청: 옷, 색, 호수, 치수가 제 칸에");
  say(rows[0]["휴대폰"] === "01000000000" && rows[0]["보호자 이름"] === "본보기 보호자" && rows[0]["받을 주소"] === "본보기시 본보기로 1" && rows[0]["하고 싶은 말"] === "행사가 오후예요" && rows[0]["알게 된 길"] === "네이버 검색", "신청: 보호자 칸(휴대폰의 앞자리 0 이 남음)");
  say(rows[0]["행사일"] === "=DATE(2027,1,23)" && rows[0]["처리방침 시행일"] === "2027-01-01" && rows[0]["대여 약관 시행일"] === "2027-01-01" && rows[0]["확인한 때"] === "2026-12-17 09:59" && rows[0]["광고 문자"] === "", "신청: 행사일은 날짜 수식, 확인한 때와 약관의 시행일");
  say(["실물 번호", "결제 주소", "금액", "메모"].every((k) => rows[0][k] === ""), "신청: 대표가 적는 칸은 비어 있음");
  say(w.sheet("신청").bare.filter((v) => !w.sheet("신청").rows()[0].includes(v)).every((v) => ["F261217-AB2C", "신청", "택배"].includes(v)), `신청: 손님이 적은 글은 모두 글자로 들어감(따옴표 없이 들어간 것: ${[...new Set(w.sheet("신청").bare)].slice(31).join(", ")})`);
  say(w.mails.length === 1 && w.mails[0].to === PROPS.NOTIFY_EMAIL && w.mails[0].subject === "[예약 신청] 1월 23일 행사, 본보기 드레스 외 1벌 (F261217-AB2C)", `신청: 알림 메일 한 통 (${w.mails[0] && w.mails[0].subject})`);
  const mail = w.mails[0].subject + "\n" + w.mails[0].body;
  say(!/본보기 보호자|0100|본보기로|110|130|행사가 오후/.test(mail) && mail.includes("오늘부터 37일 뒤") && mail.includes("https://sheets.invalid/ledger"), "신청: 알림 메일에 이름, 전화번호, 주소, 치수, 손님이 적은 말이 없고 장부 주소가 있음");
  say(w.lockHeld === 0 && w.locks === 1, "신청: 잠금을 걸고 풂");

  // 같은 신청이 다시 옴
  say(same(w.post(apply()), OK) && w.table("신청").length === 2 && w.mails.length === 1, "같은 신청 번호가 다시 오면 줄도 메일도 늘지 않음");
  say(same(w.post(apply({ no: "f261217-ab2c" })), OK) && w.table("신청").length === 2, "신청 번호의 대소문자가 달라도 같은 번호로 봄");

  // 취소와 바꾸기
  const r1 = w.post(request());
  const r2 = w.post(request({ no: "F261217-ZZZZ" }));
  const r3 = w.post(request({ last4: "9999", what: "change", detail: "호수를 6호로" }));
  const q = w.table("요청");
  say(same(r1, OK) && same(r2, OK) && same(r3, OK), "요청: 번호가 장부에 있든 없든, 뒷자리가 맞든 틀리든 답이 같음");
  say(q.length === 3 && q[0]["무엇"] === "취소" && q[0]["장부와 견줌"] === "번호와 뒷자리가 맞음" && q[1]["장부와 견줌"] === "장부에 없는 번호" && q[2]["무엇"] === "바꾸기" && q[2]["장부와 견줌"] === "뒷자리가 다름" && q[2]["바꿀 내용"] === "호수를 6호로" && q[0]["휴대폰 뒤 네 자리"] === "0000", "요청: 요청 장에 한 줄씩, 장부와 견준 것이 적힘");
  say(w.table("신청").every((r) => r["상태"] === "신청"), "요청: 취소 요청이 와도 신청 장의 상태는 저절로 바뀌지 않음");
  say(w.mails.length === 4 && w.mails[1].subject === "[취소 요청] F261217-AB2C (번호와 뒷자리가 맞음)" && !w.mails[3].body.includes("6호"), "요청: 알림 메일(바꿀 내용은 메일에 적지 않음)");
  say(same(w.post(request()), OK) && w.table("요청").length === 3 && w.mails.length === 4, "같은 요청이 다시 오면 줄이 늘지 않음");
  say(same(w.post(request({ what: "cancel", detail: "=A1" })), OK) && w.table("요청").length === 3, "취소 요청의 바꿀 내용은 버림");
  for (const [bad, why] of [[{ what: "delete" }, "what"], [{ no: "1234" }, "no"], [{ last4: "12a4" }, "last4"], [{ what: "change", detail: "" }, "detail"]]) {
    const out = w.post(request(bad));
    say(out.ok === false && out.error === why && w.table("요청").length === 3, `요청: 틀린 것은 받지 않음 (${why})`);
  }
}

// 3. 버리는 것, 받지 않는 것
{
  const w = fakeWorld({ props: PROPS, now: NOW });
  say(same(w.post(apply({ hp: "http://spam.example" })), OK) && w.table("신청").length === 0 && w.mails.length === 0 && w.book.opened.length === 0, "숨긴 칸이 채워져 온 것은 받은 척하고 버림(장부를 열지도 않음)");
  say(same(w.post(apply({ openedAt: iso(NOW - 6000), sentAt: iso(NOW - 4000) })), OK) && w.table("신청").length === 0, "신청서를 연 지 5초 안에 온 것은 받은 척하고 버림");
  say(same(w.post(request({ hp: "x" })), OK) && w.table("요청").length === 0, "요청도 숨긴 칸이 차 있으면 버림");
  const bad = [
    [{ no: "F261217-AB1C" }, "no"], [{ no: "" }, "no"], [{ items: [] }, "items"], [{ items: Array(5).fill(apply().items[0]) }, "items"], [{ items: [{ id: "", name: "" }] }, "items"],
    [{ eventDate: "2027-02-30" }, "date"], [{ eventDate: "23/01/2027" }, "date"], [{ method: "drone" }, "method"], [{ address: "" }, "address"],
    [{ name: " " }, "name"], [{ phone: "0101" }, "phone"], [{ confirmedAt: "" }, "confirm"], [{ type: "other" }, "type"],
  ];
  for (const [over, why] of bad) { const out = w.post(apply(over)); say(out.ok === false && out.error === why, `틀린 신청은 받지 않음 (${why}: ${JSON.stringify(out)})`); }
  say(w.table("신청").length === 0 && w.mails.length === 0, "틀린 신청은 장부에도 메일에도 남지 않음");
  say(same(w.post(apply({ method: "pickup", address: "" })), OK) && w.table("신청")[0]["받는 방법"] === "매장", "매장에서 받는 신청은 주소가 없어도 받음");
  say(w.post("{not json").ok === false && w.post("x".repeat(20001)).error === "size" && w.post("null").ok === false && w.post("[]").ok === false, "JSON 이 아닌 것, 너무 긴 것은 받지 않음");
  say(w.run("doPost", {}).getContent() === '{"ok":false,"error":"size"}', "빈 요청은 받지 않음");
}

// 4. 수식으로 읽힐 글, 긴 글, 이상한 값
{
  const w = fakeWorld({ props: PROPS, now: NOW });
  const evil = '=HYPERLINK("http://x.example","눌러")';
  w.post(apply({ name: evil, address: "+SUM(A1)", message: "@x\n둘째 줄\t끝" + "가".repeat(2000), source: "-1+1", items: [{ id: "=A1", name: evil, colorName: "=B1", sizeName: "=C1", height: "=1", weight: "=2", foot: "=3" }], page: "=IMPORTXML()", docs: { privacy: "=1", rental: { a: 1 } }, ad: "yes" }));
  const s = w.sheet("신청"), row = w.table("신청")[0];
  say(s.formulas.every((f) => !/HYPERLINK|SUM\(A1\)|IMPORTXML/.test(f.f)) && s.formulas.length === 5, `수식처럼 생긴 글이 수식으로 들어가지 않음(줄마다 수식은 장부의 다섯 개뿐: ${s.formulas.length})`);
  say(row["보호자 이름"] === evil.slice(0, 40) && row["옷"] === evil && row["받을 주소"] === "+SUM(A1)" && row["알게 된 길"] === "-1+1" && row["옷 번호"] === "=A1", "수식처럼 생긴 글은 글자 그대로 적힘");
  say(row["하고 싶은 말"].length === 1000 && row["하고 싶은 말"].startsWith("@x 둘째 줄 끝가"), "긴 글은 자르고 줄바꿈은 빈칸으로");
  say(row["대여 약관 시행일"] === "" && row["광고 문자"] === "", "꼴이 다른 값(글자가 아닌 것, 참이 아닌 광고 칸)은 비움");
  say(!/HYPERLINK/.test(w.mails[0].body) || w.mails[0].body.includes(evil), "알림 메일은 글자 메일");
  w.post(apply({ no: "F261217-AB3C", ad: true }));
  say(w.table("신청")[1]["광고 문자"] === "받겠다고 함", "광고 문자를 받겠다고 누른 것만 적힘");
}

// 5. 하루 한도, 메일이 안 갈 때, 설정이 빠졌을 때
{
  const abc = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const noOf = (i) => "F261217-" + abc[Math.floor(i / 1024) % 32] + abc[Math.floor(i / 32) % 32] + abc[i % 32] + "2";
  const w = fakeWorld({ props: PROPS, now: NOW });
  const one = (i) => w.post(apply({ no: noOf(i), items: [apply().items[0]] }));
  let oks = 0; for (let i = 0; i < 200; i++) if (same(one(i), OK)) oks++;
  say(oks === 200 && w.table("신청").length === 200, `하루 200줄까지 받음 (${oks})`);
  say(w.mails.length === 40 && w.mails[39].body.includes("오늘은 알림 메일을 더 보내지 않아요") && !w.mails[38].body.includes("더 보내지 않아요"), `알림 메일은 하루 40통까지, 마지막 한 통에 그 말이 적힘 (${w.mails.length})`);
  say(w.table("신청")[40]["메모"] === "오늘 알림 메일이 한도를 넘어 보내지 않았어요" && w.table("신청")[39]["메모"] === "", "메일을 못 보낸 신청은 메모 칸에 적힘");
  const over = one(200);
  say(over.ok === false && over.error === "busy" && w.table("신청").length === 200, "한도를 넘으면 받지 않음(손님 화면은 '복사해 보내기'로 감)");
  say(w.post(request()).error === "busy", "한도를 넘으면 요청도 받지 않음");
  w.clock.now = NOW + 24 * 3600000;
  say(same(one(201), OK) && w.table("신청").length === 201 && w.mails.length === 41, "다음 날에는 다시 받고 메일도 다시 감");

  const w2 = fakeWorld({ props: PROPS, now: NOW });
  w2.mailFail = true;
  say(same(w2.post(apply()), OK) && w2.table("신청").length === 2 && w2.table("신청")[0]["메모"] === "알림 메일을 보내지 못했어요", "메일이 안 가도 신청은 장부에 남고 메모에 적힘");
  say(same(w2.post(request()), OK) && w2.table("요청").length === 1, "메일이 안 가도 요청은 장부에 남음");

  const w3 = fakeWorld({ props: { SHEET_ID: "sheet-1" }, now: NOW });
  say(same(w3.post(apply()), OK) && w3.mails.length === 0 && w3.table("신청")[0]["메모"].includes("NOTIFY_EMAIL"), "알림 받을 주소가 없으면 장부에만 적고 메모에 남김");
  const w4 = fakeWorld({ props: {}, now: NOW });
  const out = w4.post(apply());
  say(out.ok === false && out.error === "server" && w4.lockHeld === 0, "장부의 ID 가 없으면 못 받았다고 답하고 잠금은 풂");
}

// 6. 대표가 칸을 옮겨도 값이 제자리에
{
  const w = fakeWorld({ props: PROPS, now: NOW });
  w.run("setup");
  const s = w.sheet("신청"), head = s.rows()[0];
  const moved = ["내가 더한 칸", ...head.filter((h) => h !== "휴대폰" && h !== "메모"), "휴대폰"]; // 앞에 칸을 더하고, 휴대폰을 뒤로 옮기고, 메모를 지움
  s.grid[0] = moved.slice();
  w.post(apply());
  const row = w.table("신청")[0], now = s.rows()[0];
  say(row["휴대폰"] === "01000000000" && row["신청 번호"] === "F261217-AB2C" && row["내가 더한 칸"] === "" && now.includes("메모") && now.indexOf("메모") === now.length - 1, "칸을 옮기거나 더해도 값이 칸 이름을 따라가고, 지운 칸은 오른쪽 끝에 다시 생김");
  say(row["나가는 날"].includes("$" + String.fromCharCode(65 + now.indexOf("행사일")) + "2-"), `옮긴 뒤의 수식도 옮긴 칸을 가리킴 (${row["나가는 날"]})`);
  say(same(w.post(request()), OK) && w.table("요청")[0]["장부와 견줌"] === "번호와 뒷자리가 맞음", "칸을 옮긴 뒤에도 취소 요청의 뒷자리를 맞게 견줌");
}

// 7. 장부의 수식을 셈해 보기(작은 계산기로)
{
  const w = fakeWorld({ props: PROPS, now: NOW });
  w.run("setup");
  const items = [apply().items[0]];
  w.post(apply({ no: "F261217-AAA2", eventDate: "2027-01-23", method: "parcel", items }));
  w.post(apply({ no: "F261217-AAA3", eventDate: "2027-01-28", method: "pickup", address: "", items }));
  w.post(apply({ no: "F261217-AAA4", eventDate: "2027-02-20", method: "parcel", items }));
  w.post(apply({ no: "F261217-AAA5", eventDate: "2027-01-24", method: "parcel", items }));
  const head = w.sheet("신청").rows()[0];
  const C = (n) => head.indexOf(n) + 1;
  const book = (edit) => {
    const sheets = { "신청": w.sheet("신청").rows(), "실물": w.sheet("실물").rows(), "설정": w.sheet("설정").rows() };
    edit(sheets);
    const m = miniSheet(sheets);
    const v = (r, n) => m.value("신청", r, C(n));
    return { m, v, day: (y, mo, d) => m.serial(y, mo, d) };
  };
  const put = (sheets, r, n, val) => { sheets["신청"][r - 1][C(n) - 1] = val; };
  // 설정이 비어 있을 때
  let b = book(() => {});
  say([2, 3, 4, 5].every((r) => b.v(r, "행사일") > 0 && b.v(r, "나가는 날") === "" && b.v(r, "돌아오는 날") === "" && b.v(r, "다시 빌려줄 수 있는 날") === "" && b.v(r, "겹침") === ""), "수식: 설정의 숫자가 비어 있으면 날짜 칸과 겹침 칸이 비어 있음");
  // 가짜 숫자(검사에만 쓰는 값): 택배는 3일 전에 보내고 2일 뒤에 돌아옴, 매장은 1일 전과 1일 뒤, 손질 2일
  const settings = (sheets) => { [3, 1, 2, 1, 2].forEach((n, i) => { sheets["설정"][i + 1][1] = n; }); };
  b = book(settings);
  say(b.v(2, "나가는 날") === b.day(2027, 1, 20) && b.v(2, "돌아오는 날") === b.day(2027, 1, 25) && b.v(2, "다시 빌려줄 수 있는 날") === b.day(2027, 1, 27), "수식: 택배는 행사일에서 설정의 날 수를 빼고 더해 나가는 날, 돌아오는 날, 다시 빌려줄 수 있는 날을 셈");
  say(b.v(3, "나가는 날") === b.day(2027, 1, 27) && b.v(3, "돌아오는 날") === b.day(2027, 1, 29) && b.v(3, "다시 빌려줄 수 있는 날") === b.day(2027, 1, 31), "수식: 매장은 매장의 날 수로 셈");
  say([2, 3, 4, 5].every((r) => b.v(r, "겹침") === ""), "수식: 실물 번호를 적기 전에는 겹침이 뜨지 않음");
  // 같은 실물을 네 줄에 적음: 2줄(1/20 ~ 1/26)과 5줄(1/21 ~ 1/27)은 겹치고, 3줄(1/27 ~ 1/30)은 2줄이 끝난 날에 나가므로 2줄과는 안 겹치지만 5줄(1/27 까지 막힘)과 겹침
  const one = (sheets) => { settings(sheets); [2, 3, 4, 5].forEach((r) => put(sheets, r, "실물 번호", "d08-5-1")); };
  b = book(one);
  say(b.v(2, "겹침") === "겹침" && b.v(5, "겹침") === "겹침" && b.v(3, "겹침") === "겹침" && b.v(4, "겹침") === "", `수식: 같은 실물의 날짜가 겹치는 줄에 '겹침' (${[2, 3, 4, 5].map((r) => b.v(r, "겹침") || "-").join(" ")})`);
  b = book((s) => { one(s); put(s, 5, "상태", "취소"); });
  say([2, 3, 4, 5].every((r) => b.v(r, "겹침") === ""), `수식: 겹친 줄을 취소로 바꾸면 겹침이 풀림. 앞 옷을 다시 빌려줄 수 있는 날에 나가는 옷은 겹치지 않음 (${[2, 3, 4, 5].map((r) => b.v(r, "겹침") || "-").join(" ")})`);
  b = book((s) => { one(s); put(s, 5, "상태", "취소"); put(s, 3, "나가는 날", b.day(2027, 1, 26)); });
  say(b.v(2, "겹침") === "겹침" && b.v(3, "겹침") === "겹침", "수식: 대표가 나가는 날을 하루 당겨 적으면 겹침이 뜸(날짜 칸은 손으로 고칠 수 있음)");
  b = book((s) => { one(s); put(s, 5, "실물 번호", "d08-5-2"); put(s, 3, "실물 번호", "d08-5-2"); });
  say(b.v(2, "겹침") === "" && b.v(4, "겹침") === "" && b.v(3, "겹침") === "겹침" && b.v(5, "겹침") === "겹침", "수식: 다른 실물끼리는 견주지 않음");
  // 실물 장에 손질 날 수를 따로 적은 옷
  b = book((s) => { one(s); s["실물"].push(["d08-5-1", "d08", "5호", "대여용", 5, "쓸 수 있음", ""]); });
  say(b.v(2, "다시 빌려줄 수 있는 날") === b.day(2027, 1, 30) && b.v(3, "겹침") === "겹침" && b.v(2, "겹침") === "겹침", "수식: 실물 장에 손질 날 수를 적은 옷은 그 숫자로 셈");
  b = book((s) => { one(s); s["실물"].push(["d08-5-1", "d08", "5호", "대여용", "", "쓸 수 있음", ""]); });
  say(b.v(2, "다시 빌려줄 수 있는 날") === b.day(2027, 1, 27), "수식: 실물 장의 손질 날 수가 비어 있으면 설정의 숫자로 셈");
}

// 8. 시험 신청, 코드에 적히면 안 되는 것
{
  const w = fakeWorld({ props: PROPS, now: NOW });
  const out = w.run("testApply");
  say(out === '{"ok":true}' && w.table("신청").length === 1 && w.table("신청")[0]["신청 번호"] === "F000000-TEST" && w.table("신청")[0]["옷"].includes("지워 주세요") && w.mails.length === 1, "testApply: 가짜 신청 한 줄과 알림 메일");
  w.run("testApply");
  say(w.table("신청").length === 1, "testApply 를 다시 돌려도 줄이 늘지 않음");
  const code = readFileSync("apps-script/reserve-intake.gs", "utf8"), readme = readFileSync("apps-script/README.md", "utf8");
  for (const [name, text] of [["reserve-intake.gs", code], ["README.md", readme]]) {
    say(!text.includes("\u00b7"), `${name}: 가운뎃점 없음`);
    say(!/휴먼3D의|mjpartner|1600-2852|mamikids\.com|schoolchorus/.test(text.replace(/휴먼3D\(마미키즈\)|휴먼3D \(마미키즈\)/g, "")), `${name}: 마미키즈(휴먼3D)의 연락처나 주소가 섞이지 않음`);
    say(!/script\.google\.com\/macros\/s\/|docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{20,}|[A-Za-z0-9._%+-]+@(gmail|naver)\.com/.test(text), `${name}: 진짜 주소, 시트 ID, 메일 주소가 적혀 있지 않음`);
  }
  say(!/getRange\([^)]*\)\.(clear|delete)|deleteRow|clearContents|UrlFetchApp|DriveApp|GmailApp/.test(code), "코드가 장부의 줄을 지우거나 다른 곳으로 내보내지 않음(UrlFetchApp, DriveApp, GmailApp 을 쓰지 않음)");
  const outs = [...code.matchAll(/return (?:json_\()?(\{[^}]*\})/g)].map((m) => m[1]).filter((t) => t.includes("ok"));
  say(outs.length >= 10 && outs.every((t) => /^\{ ok: (true|false)(, (error: (\w+|"\w+")|service: "formal-reserve"))? \}$/.test(t)), `밖으로 돌려주는 답은 ok, error, service 뿐 (${outs.length}곳)`);
}

if (errors.length) { console.error(errors.map((e) => "✗ " + e).join("\n")); console.error(`\n예약 받는 장치 검사: ${errors.length}개 걸림 (${pass}개 통과)`); process.exit(1); }
console.log(`예약 받는 장치 검사 통과: ${pass}줄 (가짜 구글로 돌린 것. 진짜 구글 계정에서는 아직 돌려 보지 않음)`);
