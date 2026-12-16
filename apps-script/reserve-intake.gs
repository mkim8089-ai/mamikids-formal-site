/**
 * 마미키즈 포멀 대여 예약 신청 받기 (구글 Apps Script 웹앱) — 진짜 구글 계정에서는 아직 돌려 보지 않은 초안.
 *
 * 홈페이지의 대여 예약 신청서(/apply/)와 '신청한 뒤'의 취소, 바꾸기 칸이 보낸 것을 받아서
 *  1) 구글 시트 '예약 장부'의 '신청' 장에 옷 한 벌마다 한 줄을 적고(취소와 바꾸기는 '요청' 장에 한 줄)
 *  2) 알림 메일을 보낸다. 메일에는 손님의 이름, 전화번호, 주소, 아이 치수를 적지 않는다(장부에서 본다).
 *
 * 지키는 것
 *  - 받기만 한다. 장부에 무엇이 있는지 밖으로 돌려주지 않는다(답은 받았다, 못 받았다 뿐).
 *    취소 요청의 신청 번호가 장부에 있든 없든 답이 같다.
 *  - 같은 신청 번호가 다시 오면 새 줄을 만들지 않는다.
 *  - 사람 눈에 안 보이는 칸이 채워져 온 것, 신청서를 연 지 몇 초 안에 온 것은 버린다.
 *  - 손님이 적은 글은 시트가 수식으로 읽지 않게 글자로 넣는다.
 *  - 장부의 줄을 지우거나 상태를 바꾸지 않는다. 그것은 대표가 장부에서 한다.
 *
 * 설정 값은 코드에 적지 않고 [프로젝트 설정] → [스크립트 속성]에 넣는다.
 *   SHEET_ID      예약 장부 시트의 ID (시트 주소의 /d/ 와 /edit 사이 글자)
 *   NOTIFY_EMAIL  알림을 받을 메일 주소. 두 곳 넘게, 쉼표로 이어 적는다
 *
 * 처음 한 번 setup 을 돌리면 장부의 다섯 장(신청, 요청, 실물, 설정, 오늘)이 만들어진다.
 * 홈페이지와 주고받는 꼴은 docs/설계/신청서.md 3번, 설치 순서는 apps-script/README.md.
 */

var SENDER_NAME = "마미키즈 포멀 홈페이지"; // 알림 메일의 보낸 사람 이름
var TZ = "Asia/Seoul";
var MAX_ITEMS = 4;            // 신청서가 한 번에 받는 옷의 수와 같게
var MAX_BODY = 20000;         // 이보다 긴 것은 신청서가 보낸 것이 아니다
var MIN_SECONDS = 5;          // 신청서를 연 지 이 초 안에 온 것은 사람이 적은 것이 아니라고 본다
var MAX_ROWS_PER_DAY = 200;   // 하루에 이보다 많이 오면 더 받지 않는다(손님 화면은 '복사해 보내기'로 간다)
var MAX_MAILS_PER_DAY = 40;   // 하루에 보내는 알림 메일의 한도(구글이 하루에 보내 주는 메일 수에 걸리지 않게)
var NO_RE = /^F\d{6}-[2-9A-HJ-NP-Z]{4}$/;

var SHEETS = { apply: "신청", request: "요청", stock: "실물", settings: "설정", today: "오늘" };
var STATUS = ["신청", "확인(결제 기다림)", "결제 끝", "나감", "돌아옴", "손질 끝", "취소"];
var METHOD = { pickup: "매장", parcel: "택배" };
var WHAT = { cancel: "취소", change: "바꾸기" };

// '신청' 장의 칸. 앞의 여덟 칸은 '오늘' 장이 그대로 보여 주는 칸이라 손님의 이름과 연락처를 두지 않는다.
var APPLY_HEAD = [
  "신청 번호", "받은 때", "상태", "옷", "색", "호수", "행사일", "받는 방법",
  "실물 번호", "나가는 날", "돌아오는 날", "다시 빌려줄 수 있는 날", "겹침", "결제 주소", "금액", "메모",
  "보호자 이름", "휴대폰", "받을 주소", "키", "몸무게", "발 길이", "하고 싶은 말", "알게 된 길", "광고 문자",
  "확인한 때", "처리방침 시행일", "대여 약관 시행일", "옷 번호", "몇 벌 가운데", "신청서를 연 주소"
];
var REQUEST_HEAD = ["받은 때", "무엇", "신청 번호", "휴대폰 뒤 네 자리", "바꿀 내용", "장부와 견줌", "처리한 날", "메모"];
var STOCK_HEAD = ["실물 번호", "옷 번호", "호수", "쓰임", "손질 날 수", "상태", "메모"];
var STOCK_USE = ["대여용", "판매용", "둘 다"];
var STOCK_STATE = ["쓸 수 있음", "수선 중", "팔림", "못 씀"];
// '설정' 장. 값은 비워 둔다. 대표가 대여 규정을 정한 뒤에 적는다. 비어 있는 동안에는 날짜 칸이 비어 있다.
var SETTINGS = [
  ["택배로 보낼 때: 행사일 며칠 전에 보내는지", "신청의 '나가는 날'이 이 숫자로 셈해져요"],
  ["매장에서 찾아갈 때: 행사일 며칠 전부터 찾아갈 수 있는지", ""],
  ["택배로 돌려받을 때: 행사일 며칠 뒤에 옷이 매장에 돌아오는지", "신청의 '돌아오는 날'이 이 숫자로 셈해져요"],
  ["매장으로 돌려줄 때: 행사일 며칠 뒤까지 돌려주는지", ""],
  ["돌아온 옷을 손질해 다시 내보내기까지 며칠 걸리는지", "'실물' 장에 손질 날 수를 따로 적지 않은 옷에 쓰여요"]
];
var LIMITS = { name: 40, address: 200, message: 1000, source: 40, itemName: 80, colorName: 30, sizeName: 30, id: 40, num: 8, page: 300, doc: 20, detail: 1000 };

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents;
    if (!raw || raw.length > MAX_BODY) return json_({ ok: false, error: "size" });
    var body = JSON.parse(raw);
    if (!body || typeof body !== "object") return json_({ ok: false, error: "shape" });
    // 사람 눈에 안 보이는 칸이 채워져 온 것은 받은 척하고 버린다.
    if (text_(body.hp, 50)) return json_({ ok: true });
    if (body.type === "apply") return json_(apply_(body));
    if (body.type === "request") return json_(request_(body));
    return json_({ ok: false, error: "type" });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: "server" });
  }
}

// 주소를 브라우저로 열었을 때: 살아 있는지만 알려 준다. 장부의 내용은 내보내지 않는다.
function doGet() {
  return json_({ ok: true, service: "formal-reserve" });
}

// ---------- 신청 ----------
function apply_(body) {
  var a = cleanApply_(body);
  var problem = checkApply_(a);
  if (problem) return { ok: false, error: problem };
  // 신청서를 연 지 몇 초 안에 온 것은 받은 척하고 버린다.
  var opened = Date.parse(a.openedAt), sent = Date.parse(a.sentAt);
  if (!isNaN(opened) && !isNaN(sent) && sent - opened < MIN_SECONDS * 1000) return { ok: true };

  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var ss, sheet, firstRow, mailNote = "";
  try {
    ss = SpreadsheetApp.openById(props.getProperty("SHEET_ID"));
    sheet = sheetOf_(ss, SHEETS.apply, APPLY_HEAD);
    var head = headOf_(sheet, APPLY_HEAD);
    if (hasNo_(sheet, head, a.no)) return { ok: true }; // 같은 신청이 다시 온 것
    if (!underDailyCap_(props, "ROWS", a.items.length, MAX_ROWS_PER_DAY)) return { ok: false, error: "busy" };
    var now = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd HH:mm");
    firstRow = sheet.getLastRow() + 1;
    a.items.forEach(function (it, i) {
      sheet.appendRow(applyRow_(head, sheet.getLastRow() + 1, a, it, i, now));
    });
  } finally {
    lock.releaseLock();
  }
  try {
    mailNote = notifyApply_(props, ss, a);
  } catch (mailErr) {
    console.error(mailErr);
    mailNote = "알림 메일을 보내지 못했어요";
  }
  if (mailNote) {
    try { sheet.getRange(firstRow, headOf_(sheet, APPLY_HEAD).indexOf("메모") + 1).setValue("'" + mailNote); } catch (noteErr) { console.error(noteErr); }
  }
  return { ok: true };
}

function cleanApply_(b) {
  var items = Array.isArray(b.items) ? b.items.slice(0, MAX_ITEMS + 1) : [];
  var docs = b.docs && typeof b.docs === "object" ? b.docs : {};
  return {
    no: text_(b.no, 20).toUpperCase(),
    items: items.map(function (it) {
      it = it && typeof it === "object" ? it : {};
      return {
        id: text_(it.id, LIMITS.id), name: text_(it.name, LIMITS.itemName),
        colorName: text_(it.colorName, LIMITS.colorName) || text_(it.color, LIMITS.colorName),
        sizeName: text_(it.sizeName, LIMITS.sizeName) || text_(it.size, LIMITS.sizeName),
        height: text_(it.height, LIMITS.num), weight: text_(it.weight, LIMITS.num), foot: text_(it.foot, LIMITS.num)
      };
    }),
    eventDate: text_(b.eventDate, 10),
    method: text_(b.method, 10),
    address: text_(b.address, LIMITS.address),
    name: text_(b.name, LIMITS.name),
    phone: text_(b.phone, 20).replace(/\D/g, ""),
    message: text_(b.message, LIMITS.message),
    source: text_(b.source, LIMITS.source),
    ad: b.ad === true,
    confirmedAt: text_(b.confirmedAt, 30),
    docPrivacy: text_(docs.privacy, LIMITS.doc),
    docRental: text_(docs.rental, LIMITS.doc),
    openedAt: text_(b.openedAt, 30),
    sentAt: text_(b.sentAt, 30),
    page: text_(b.page, LIMITS.page)
  };
}

// 브라우저에서 한 검사를 한 번 더 한다. 문제가 있으면 이유를, 없으면 빈 글자를 돌려준다.
function checkApply_(a) {
  if (!NO_RE.test(a.no)) return "no";
  if (a.items.length < 1 || a.items.length > MAX_ITEMS) return "items";
  for (var i = 0; i < a.items.length; i++) if (!a.items[i].id || !a.items[i].name) return "items";
  if (!dateParts_(a.eventDate)) return "date";
  if (!METHOD[a.method]) return "method";
  if (a.method === "parcel" && !a.address) return "address";
  if (!a.name) return "name";
  if (a.phone.length < 9 || a.phone.length > 12) return "phone";
  if (!a.confirmedAt) return "confirm";
  return "";
}

function applyRow_(head, r, a, it, i, now) {
  var col = function (name) { return "$" + letter_(head.indexOf(name) + 1); };
  var at = function (name) { return col(name) + r; };
  var whole = function (name) { return col(name) + ":" + col(name); };
  var S = "'" + SHEETS.settings + "'!", d = dateParts_(a.eventDate);
  var parcel = at("받는 방법") + '="' + METHOD.parcel + '"';
  var before = "IF(" + parcel + "," + S + "$B$2," + S + "$B$3)";
  var after = "IF(" + parcel + "," + S + "$B$4," + S + "$B$5)";
  var own = "IFERROR(VLOOKUP(" + at("실물 번호") + ",'" + SHEETS.stock + "'!$A:$E,5,FALSE),\"\")";
  var v = {
    "신청 번호": a.no,
    "받은 때": "'" + now,
    "상태": STATUS[0],
    "옷": "'" + it.name,
    "색": "'" + it.colorName,
    "호수": "'" + it.sizeName,
    // 날짜는 수식으로 넣는다. 시트와 스크립트의 시간대가 달라도 하루가 밀리지 않는다.
    "행사일": "=DATE(" + d[0] + "," + d[1] + "," + d[2] + ")",
    "받는 방법": METHOD[a.method],
    "나가는 날": "=IF(OR(" + at("행사일") + '="",' + before + '=""),"",' + at("행사일") + "-" + before + ")",
    "돌아오는 날": "=IF(OR(" + at("행사일") + '="",' + after + '=""),"",' + at("행사일") + "+" + after + ")",
    "다시 빌려줄 수 있는 날": "=IF(" + at("돌아오는 날") + '="","",IF(' + own + '<>"",' + at("돌아오는 날") + "+" + own + ",IF(" + S + '$B$6="","",' + at("돌아오는 날") + "+" + S + "$B$6)))",
    // 같은 실물에서 취소가 아닌 두 줄의 [나가는 날 ~ 다시 빌려줄 수 있는 날 전날]이 하루라도 겹치면 '겹침'
    "겹침": "=IF(OR(" + at("실물 번호") + '="",' + at("나가는 날") + '="",' + at("다시 빌려줄 수 있는 날") + '="",' + at("상태") + '="취소"),"",IF(COUNTIFS(' +
      whole("실물 번호") + "," + at("실물 번호") + "," + whole("상태") + ',"<>취소",' + whole("나가는 날") + ',"<"&' + at("다시 빌려줄 수 있는 날") + "," +
      whole("다시 빌려줄 수 있는 날") + ',">"&' + at("나가는 날") + ')>1,"겹침",""))',
    "보호자 이름": "'" + a.name,
    "휴대폰": "'" + a.phone,
    "받을 주소": "'" + a.address,
    "키": "'" + it.height,
    "몸무게": "'" + it.weight,
    "발 길이": "'" + it.foot,
    "하고 싶은 말": "'" + a.message,
    "알게 된 길": "'" + a.source,
    "광고 문자": a.ad ? "받겠다고 함" : "",
    "확인한 때": "'" + stamp_(a.confirmedAt),
    "처리방침 시행일": "'" + a.docPrivacy,
    "대여 약관 시행일": "'" + a.docRental,
    "옷 번호": "'" + it.id,
    "몇 벌 가운데": "'" + (i + 1) + "/" + a.items.length,
    "신청서를 연 주소": "'" + a.page
  };
  return head.map(function (h) { return v[h] == null ? "" : v[h]; });
}

function notifyApply_(props, ss, a) {
  var to = props.getProperty("NOTIFY_EMAIL");
  if (!to) return "알림 받을 메일 주소(NOTIFY_EMAIL)가 없어 알림을 보내지 못했어요";
  var gate = mailGate_(props);
  if (gate === "stop") return "오늘 알림 메일이 한도를 넘어 보내지 않았어요";
  var d = dateParts_(a.eventDate), first = a.items[0];
  var left = daysLeft_(d);
  var lines = [
    "대여 예약 신청이 왔어요. 아직 확정이 아니에요.",
    "",
    "신청 번호: " + a.no,
    "행사일: " + a.eventDate + (left >= 0 ? " (오늘부터 " + left + "일 뒤)" : ""),
    "받는 방법: " + METHOD[a.method]
  ];
  a.items.forEach(function (it, i) {
    lines.push("옷 " + (i + 1) + ": " + [it.name, it.colorName, it.sizeName || "호수 모름"].filter(String).join(", "));
  });
  if (a.message) lines.push("하고 싶은 말이 적혀 있어요.");
  lines.push("", "보호자 이름과 연락처, 아이 치수는 장부의 '신청' 장에서 봐 주세요.", "장부: " + ss.getUrl());
  if (gate === "last") lines.push("", "오늘은 알림 메일을 더 보내지 않아요(하루 " + MAX_MAILS_PER_DAY + "통까지). 이 뒤에 온 신청은 장부에서 직접 봐 주세요.");
  MailApp.sendEmail({
    to: to,
    name: SENDER_NAME,
    subject: "[예약 신청] " + d[1] + "월 " + d[2] + "일 행사, " + first.name + (a.items.length > 1 ? " 외 " + (a.items.length - 1) + "벌" : "") + " (" + a.no + ")",
    body: lines.join("\n")
  });
  return "";
}

// ---------- 취소와 바꾸기 요청 ----------
function request_(b) {
  var q = {
    what: text_(b.what, 10),
    no: text_(b.no, 20).toUpperCase(),
    last4: text_(b.last4, 4),
    detail: text_(b.detail, LIMITS.detail),
    page: text_(b.page, LIMITS.page)
  };
  if (!WHAT[q.what]) return { ok: false, error: "what" };
  if (!NO_RE.test(q.no)) return { ok: false, error: "no" };
  if (!/^\d{4}$/.test(q.last4)) return { ok: false, error: "last4" };
  if (q.what === "change" && !q.detail) return { ok: false, error: "detail" };
  if (q.what === "cancel") q.detail = "";

  var props = PropertiesService.getScriptProperties();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var ss, match;
  try {
    ss = SpreadsheetApp.openById(props.getProperty("SHEET_ID"));
    var sheet = sheetOf_(ss, SHEETS.request, REQUEST_HEAD);
    var head = headOf_(sheet, REQUEST_HEAD);
    if (sameRequest_(sheet, head, q)) return { ok: true }; // 같은 요청이 다시 온 것
    if (!underDailyCap_(props, "ROWS", 1, MAX_ROWS_PER_DAY)) return { ok: false, error: "busy" };
    match = matchOf_(ss, q);
    var v = {
      "받은 때": "'" + Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd HH:mm"),
      "무엇": WHAT[q.what], "신청 번호": q.no, "휴대폰 뒤 네 자리": "'" + q.last4, "바꿀 내용": "'" + q.detail, "장부와 견줌": match
    };
    sheet.appendRow(head.map(function (h) { return v[h] == null ? "" : v[h]; }));
  } finally {
    lock.releaseLock();
  }
  try {
    var to = props.getProperty("NOTIFY_EMAIL"), gate = to ? mailGate_(props) : "stop";
    if (gate !== "stop") {
      var lines = [
        WHAT[q.what] + " 요청이 왔어요. 장부는 저절로 바뀌지 않아요. 확인한 뒤 '신청' 장의 상태를 직접 고쳐 주세요.",
        "",
        "신청 번호: " + q.no,
        "장부와 견줌: " + match
      ];
      if (q.what === "change") lines.push("바꿀 내용은 장부의 '요청' 장에 적혀 있어요.");
      lines.push("", "장부: " + ss.getUrl());
      if (gate === "last") lines.push("", "오늘은 알림 메일을 더 보내지 않아요(하루 " + MAX_MAILS_PER_DAY + "통까지). 이 뒤에 온 것은 장부에서 직접 봐 주세요.");
      MailApp.sendEmail({ to: to, name: SENDER_NAME, subject: "[" + WHAT[q.what] + " 요청] " + q.no + " (" + match + ")", body: lines.join("\n") });
    }
  } catch (mailErr) {
    console.error(mailErr);
  }
  // 신청 번호가 장부에 있든 없든 같은 답을 한다(번호를 넣어 보며 장부를 떠보지 못하게).
  return { ok: true };
}

function matchOf_(ss, q) {
  var sheet = ss.getSheetByName(SHEETS.apply);
  if (!sheet || sheet.getLastRow() < 2) return "장부에 없는 번호";
  var head = headOf_(sheet, APPLY_HEAD);
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, head.length).getValues();
  var cNo = head.indexOf("신청 번호"), cPhone = head.indexOf("휴대폰"), found = false;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][cNo]).trim() !== q.no) continue;
    found = true;
    if (String(rows[i][cPhone]).replace(/\D/g, "").slice(-4) === q.last4) return "번호와 뒷자리가 맞음";
  }
  return found ? "뒷자리가 다름" : "장부에 없는 번호";
}

function sameRequest_(sheet, head, q) {
  if (sheet.getLastRow() < 2) return false;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, head.length).getValues();
  var c = function (name) { return head.indexOf(name); };
  return rows.some(function (r) {
    return String(r[c("신청 번호")]).trim() === q.no && String(r[c("무엇")]) === WHAT[q.what] && String(r[c("바꿀 내용")]) === q.detail && String(r[c("처리한 날")]) === "";
  });
}

// ---------- 함께 쓰는 것 ----------
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// 글자만 남기고(줄바꿈은 빈칸으로) 길이를 자른다.
function text_(v, max) {
  if (v == null || typeof v === "object") return "";
  return String(v).replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
}

function dateParts_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  if (!m) return null;
  var y = +m[1], mo = +m[2], d = +m[3];
  if (y < 2026 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
  return [y, mo, d];
}

// 오늘(한국 날짜)부터 그 날까지 며칠 남았는지
function daysLeft_(d) {
  var t = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd").split("-");
  return Math.round((Date.UTC(d[0], d[1] - 1, d[2]) - Date.UTC(+t[0], +t[1] - 1, +t[2])) / 86400000);
}

// 브라우저가 보낸 때(세계 표준시 글자)를 한국 시간의 읽기 쉬운 글자로
function stamp_(iso) {
  var t = Date.parse(iso);
  return isNaN(t) ? iso : Utilities.formatDate(new Date(t), TZ, "yyyy-MM-dd HH:mm");
}

function letter_(n) {
  var s = "";
  while (n > 0) { s = String.fromCharCode(65 + (n - 1) % 26) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// 그 이름의 장을 돌려준다. 없으면 만들고 첫 줄에 칸 이름을 적는다.
function sheetOf_(ss, name, heads) {
  var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sheet.getLastRow() === 0) sheet.appendRow(heads);
  return sheet;
}

// 첫 줄의 칸 이름을 읽는다. 장부에 없는 칸은 오른쪽 끝에 만든다(대표가 칸을 옮기거나 더해도 값이 제자리에 가게).
function headOf_(sheet, heads) {
  var width = Math.max(sheet.getLastColumn(), 1);
  var head = sheet.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return String(h).trim(); });
  heads.forEach(function (h) {
    if (head.indexOf(h) < 0) {
      head.push(h);
      sheet.getRange(1, head.length).setValue(h);
    }
  });
  return head;
}

function hasNo_(sheet, head, no) {
  var last = sheet.getLastRow();
  if (last < 2) return false;
  var ids = sheet.getRange(2, head.indexOf("신청 번호") + 1, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === no) return true;
  return false;
}

// 하루에 받는 줄 수를 센다. 한도 안이면 더하고 참을 돌려준다.
function underDailyCap_(props, key, add, max) {
  var day = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
  var count = props.getProperty(key + "_DAY") === day ? Number(props.getProperty(key + "_COUNT")) || 0 : 0;
  if (count + add > max) return false;
  props.setProperty(key + "_DAY", day);
  props.setProperty(key + "_COUNT", String(count + add));
  return true;
}

// 알림 메일을 보내도 되는지: 'go'(보냄), 'last'(오늘의 마지막 한 통), 'stop'(보내지 않음)
function mailGate_(props) {
  var day = Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd");
  var count = props.getProperty("MAILS_DAY") === day ? Number(props.getProperty("MAILS_COUNT")) || 0 : 0;
  if (count >= MAX_MAILS_PER_DAY) return "stop";
  props.setProperty("MAILS_DAY", day);
  props.setProperty("MAILS_COUNT", String(count + 1));
  return count + 1 === MAX_MAILS_PER_DAY ? "last" : "go";
}

// ---------- 처음 한 번: 장부의 틀 만들기 (편집기에서 setup 을 골라 실행) ----------
// 이미 있는 장과 적혀 있는 값은 건드리지 않는다. 여러 번 돌려도 된다.
function setup() {
  var ss = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SHEET_ID"));
  ss.setSpreadsheetTimeZone(TZ);

  var apply = sheetOf_(ss, SHEETS.apply, APPLY_HEAD);
  var head = headOf_(apply, APPLY_HEAD);
  var L = function (name) { return letter_(head.indexOf(name) + 1); };
  apply.setFrozenRows(1);
  apply.setFrozenColumns(1);
  list_(apply, L("상태"), STATUS);
  ["행사일", "나가는 날", "돌아오는 날", "다시 빌려줄 수 있는 날"].forEach(function (n) { apply.getRange(L(n) + "2:" + L(n)).setNumberFormat("yyyy-mm-dd"); });
  // 겹친 줄은 빨갛게, 취소한 줄은 흐리게
  var all = apply.getRange("A2:" + letter_(head.length));
  apply.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied("=$" + L("겹침") + '2="겹침"').setBackground("#f8d7da").setRanges([all]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied("=$" + L("상태") + '2="취소"').setFontColor("#999999").setRanges([all]).build()
  ]);

  var request = sheetOf_(ss, SHEETS.request, REQUEST_HEAD);
  request.setFrozenRows(1);

  var stock = sheetOf_(ss, SHEETS.stock, STOCK_HEAD);
  stock.setFrozenRows(1);
  list_(stock, "D", STOCK_USE);
  list_(stock, "F", STOCK_STATE);

  var settings = ss.getSheetByName(SHEETS.settings) || ss.insertSheet(SHEETS.settings);
  if (settings.getLastRow() === 0) {
    settings.appendRow(["무엇", "숫자(날 수)", "어디에 쓰이는지"]);
    SETTINGS.forEach(function (row) { settings.appendRow([row[0], "", row[1]]); });
    settings.setFrozenRows(1);
  }

  var today = ss.getSheetByName(SHEETS.today) || ss.insertSheet(SHEETS.today, 0);
  if (today.getLastRow() === 0) todayView_(today, head);
  return "장부의 틀을 만들었어요";
}

function list_(sheet, colLetter, values) {
  sheet.getRange(colLetter + "2:" + colLetter).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(true).build());
}

// '오늘' 장: 날마다 보는 화면. 묶음마다 열다섯 줄까지 보여 주고, 모두 몇 줄인지는 제목에 적힌다.
function todayView_(sheet, head) {
  var A = "'" + SHEETS.apply + "'!", R = "'" + SHEETS.request + "'!";
  var L = function (name) { return letter_(head.indexOf(name) + 1); };
  var whole = function (name) { return A + "$" + L(name) + "$2:$" + L(name); };
  var show = A + "$A$2:$I"; // 신청 번호부터 실물 번호까지. 손님의 이름과 연락처는 이 화면에 나오지 않는다
  var names = APPLY_HEAD.slice(0, 9);
  var live = whole("상태") + '<>"취소"';
  var blocks = [
    ['="아직 답하지 않은 신청: "&COUNTIF(' + whole("상태") + ',"신청")&"줄"', names, "FILTER(" + show + "," + whole("상태") + '="신청")'],
    ['="아직 처리하지 않은 취소, 바꾸기 요청: "&COUNTIFS(' + R + '$C$2:$C,"<>",' + R + '$G$2:$G,"")&"줄"', REQUEST_HEAD.slice(0, 6), "FILTER(" + R + "$A$2:$F," + R + '$C$2:$C<>"",' + R + '$G$2:$G="")'],
    ['="오늘 나갈 옷: "&COUNTIFS(' + whole("나가는 날") + ",TODAY()," + whole("상태") + ',"<>취소")&"줄"', names, "FILTER(" + show + "," + whole("나가는 날") + "=TODAY()," + live + ")"],
    ['="오늘 돌아올 옷: "&COUNTIFS(' + whole("돌아오는 날") + ",TODAY()," + whole("상태") + ',"<>취소")&"줄"', names, "FILTER(" + show + "," + whole("돌아오는 날") + "=TODAY()," + live + ")"],
    ['="결제를 기다리는 신청: "&COUNTIF(' + whole("상태") + ',"' + STATUS[1] + '")&"줄"', names, "FILTER(" + show + "," + whole("상태") + '="' + STATUS[1] + '")'],
    ['="겹친 줄: "&COUNTIF(' + whole("겹침") + ',"겹침")&"줄"', names, "FILTER(" + show + "," + whole("겹침") + '="겹침")']
  ];
  var per = 18;
  blocks.forEach(function (b, i) {
    var top = 1 + i * per;
    sheet.getRange(top, 1).setValue(b[0]).setFontWeight("bold");
    sheet.getRange(top + 1, 1, 1, b[1].length).setValues([b[1]]).setFontColor("#666666");
    sheet.getRange(top + 2, 1).setValue('=IFERROR(ARRAY_CONSTRAIN(' + b[2] + ",15," + b[1].length + '),"없음")');
  });
  sheet.getRange("G:G").setNumberFormat("yyyy-mm-dd");
}

// ---------- 시험: 가짜 신청 한 건을 장부에 넣어 본다 (편집기에서 testApply 를 골라 실행) ----------
// 홈페이지 없이도 장부와 알림 메일이 되는지 볼 수 있다. 본 뒤에는 '신청' 장에서 그 줄을 지운다.
function testApply() {
  var now = new Date();
  var body = {
    type: "apply", v: 1, no: "F000000-TEST",
    items: [{ id: "test", name: "시험 신청(지워 주세요)", colorName: "시험", sizeName: "", height: "100", weight: "16", foot: "" }],
    eventDate: Utilities.formatDate(new Date(now.getTime() + 30 * 86400000), TZ, "yyyy-MM-dd"),
    method: "pickup", address: "", name: "시험", phone: "01000000000", message: "", source: "", ad: false,
    confirmedAt: now.toISOString(), docs: { privacy: "", rental: "" },
    openedAt: new Date(now.getTime() - 60000).toISOString(), sentAt: now.toISOString(), page: "testApply", hp: ""
  };
  var out = doPost({ postData: { contents: JSON.stringify(body) } }).getContent();
  console.log(out + " → '신청' 장에 'F000000-TEST' 줄이 생겼는지, 알림 메일이 왔는지 봐 주세요. 같은 번호는 한 번만 들어가요.");
  return out;
}
