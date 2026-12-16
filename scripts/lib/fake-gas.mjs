// 구글 Apps Script 를 흉내 낸 가짜 세상. apps-script/reserve-intake.gs 를 그대로 돌려 보는 검사가 쓴다.
// 진짜 구글에는 아무것도 보내지 않는다. 시트의 수식은 셈하지 않고 글자로만 적어 둔다(수식이 맞는지는 진짜 시트에서 봐야 한다).
import { readFileSync } from "node:fs";
import vm from "node:vm";

const colOf = (letters) => letters.split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

function fakeSheet(name, book) {
  const grid = [];
  const cell = (r, c) => { while (grid.length < r) grid.push([]); const row = grid[r - 1]; while (row.length < c) row.push(""); return row; };
  // 진짜 시트처럼: 작은따옴표로 시작하면 글자로, = 로 시작하면 수식으로 넣는다.
  const put = (r, c, v) => {
    const row = cell(r, c);
    if (typeof v === "string" && v.startsWith("'")) row[c - 1] = v.slice(1);
    else {
      if (typeof v === "string" && v.startsWith("=")) sheet.formulas.push({ r, c, f: v });
      else if (typeof v === "string" && v !== "") sheet.bare.push(v); // 따옴표 없이 들어간 글자(시트가 제멋대로 읽을 수 있는 것)
      row[c - 1] = v;
    }
  };
  const lastRow = () => { for (let i = grid.length; i > 0; i--) if (grid[i - 1].some((v) => v !== "" && v != null)) return i; return 0; };
  const lastCol = () => Math.max(0, ...grid.map((r) => { for (let i = r.length; i > 0; i--) if (r[i - 1] !== "" && r[i - 1] != null) return i; return 0; }));
  const range = (r, c, nr = 1, nc = 1) => {
    const self = {
      getValue: () => cell(r, c)[c - 1],
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = cell(r + i, c + j)[c + j - 1]; return v == null ? "" : v; })),
      setValue: (v) => { put(r, c, v); return self; },
      setValues: (vs) => { vs.forEach((row, i) => row.forEach((v, j) => put(r + i, c + j, v))); return self; },
      setNumberFormat: (f) => { sheet.formats.push(f); return self; },
      setDataValidation: (v) => { sheet.validations.push(v); return self; },
      setFontWeight: () => self, setFontColor: () => self, setBackground: () => self,
    };
    return self;
  };
  const sheet = {
    name, grid, formulas: [], bare: [], formats: [], validations: [], rules: [],
    getName: () => name,
    getLastRow: lastRow,
    getLastColumn: lastCol,
    appendRow: (values) => { const r = lastRow() + 1; values.forEach((v, i) => put(r, i + 1, v)); book.appended++; return sheet; },
    getRange: (a, b, c, d) => {
      if (typeof a === "number") return range(a, b, c, d);
      const m = /^([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/.exec(a);
      if (!m) throw new Error("가짜 시트가 모르는 범위: " + a);
      return range(Number(m[2] || 1), colOf(m[1]), 1, 1);
    },
    setFrozenRows: () => sheet, setFrozenColumns: () => sheet,
    setConditionalFormatRules: (rules) => { sheet.rules = rules; },
    rows: () => grid.slice(0, lastRow()).map((r) => r.slice()),
  };
  return sheet;
}

// props: 스크립트 속성, now: '지금'(바꿀 수 있음)
export function fakeWorld({ props = {}, now = Date.parse("2026-12-17T10:00:00+09:00"), file = "apps-script/reserve-intake.gs" } = {}) {
  const clock = { now };
  class FakeDate extends Date {
    constructor(...a) { if (a.length) super(...a); else super(clock.now); }
    static now() { return clock.now; }
  }
  const store = new Map(Object.entries(props));
  const book = { sheets: new Map(), order: [], appended: 0, timeZone: "", opened: [] };
  const ss = {
    getSheetByName: (n) => book.sheets.get(n) || null,
    insertSheet: (n, index) => { const s = fakeSheet(n, book); book.sheets.set(n, s); if (index === 0) book.order.unshift(n); else book.order.push(n); return s; },
    getUrl: () => "https://sheets.invalid/ledger",
    setSpreadsheetTimeZone: (tz) => { book.timeZone = tz; },
  };
  const mails = [];
  const world = { clock, store, book, mails, mailFail: false, lockHeld: 0, locks: 0, errors: [] };
  // 조건부 서식과 고르는 칸을 만드는 것: 무엇을 불렀는지만 적어 둔다
  const builder = {};
  builder.same = (t) => new Proxy(t, { get: (t2, k) => (k === "build" ? () => t2 : k in t2 ? t2[k] : (...a) => { t2[k] = a; return builder.same(t2); }) });
  const sandbox = {
    Date: FakeDate, JSON, Math, String, Number, Array, Object, RegExp, isNaN, parseInt,
    console: { log: () => {}, error: (e) => world.errors.push(String(e && e.message || e)) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (store.has(k) ? store.get(k) : null), setProperty: (k, v) => { store.set(k, String(v)); } }) },
    LockService: { getScriptLock: () => ({ waitLock: () => { if (world.lockHeld) throw new Error("lock"); world.lockHeld++; world.locks++; }, releaseLock: () => { world.lockHeld--; } }) },
    SpreadsheetApp: {
      openById: (id) => { book.opened.push(id); if (!id) throw new Error("no sheet id"); return ss; },
      newConditionalFormatRule: () => builder.same({ kind: "rule" }),
      newDataValidation: () => builder.same({ kind: "validation" }),
    },
    MailApp: { sendEmail: (m) => { if (world.mailFail) throw new Error("mail quota"); mails.push(m); } },
    Utilities: {
      formatDate: (d, tz, fmt) => {
        const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
        return fmt.replace("yyyy", p.year).replace("MM", p.month).replace("dd", p.day).replace("HH", p.hour).replace("mm", p.minute);
      },
    },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ setMimeType: () => ({ getContent: () => t }) }) },
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(file, "utf8"), sandbox);
  world.run = (fn, ...args) => sandbox[fn](...args);
  // 홈페이지가 하는 것처럼 글자로 된 JSON 을 보낸다. 돌려받은 답을 돌려준다.
  world.post = (body) => JSON.parse(sandbox.doPost({ postData: { contents: typeof body === "string" ? body : JSON.stringify(body) } }).getContent());
  world.get = () => JSON.parse(sandbox.doGet().getContent());
  world.sheet = (n) => book.sheets.get(n);
  // 장의 줄을 칸 이름으로 읽는다
  world.table = (n) => { const s = book.sheets.get(n); if (!s) return []; const [head, ...rows] = s.rows(); return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] == null ? "" : r[i]]))); };
  return world;
}
