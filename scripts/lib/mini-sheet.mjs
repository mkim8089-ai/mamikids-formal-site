// 예약 장부의 수식을 셈해 보는 아주 작은 계산기. 검사(check-reserve.mjs)만 쓴다.
// 구글 시트가 아니다: 장부가 쓰는 함수(IF, OR, DATE, IFERROR, VLOOKUP, COUNTIFS)와 셈(+, -, &, 견주기)만 알고,
// 구글 시트의 규칙을 Claude 가 아는 대로 옮긴 것이다. 여기서 맞아도 진짜 시트에서 한 번은 봐야 한다.
const colOf = (letters) => letters.split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const ERR = Symbol("err");

function tokens(src) {
  const out = []; let i = 0;
  const re = /^(?:'([^']+)'!)?\$?([A-Z]{1,3})\$?(\d+)?(?::\$?([A-Z]{1,3})\$?(\d+)?)?/;
  while (i < src.length) {
    const ch = src[i];
    if (ch === " ") { i++; continue; }
    if (ch === '"') { let j = i + 1, s = ""; while (j < src.length) { if (src[j] === '"') { if (src[j + 1] === '"') { s += '"'; j += 2; continue; } break; } s += src[j++]; } out.push({ t: "str", v: s }); i = j + 1; continue; }
    if (/\d/.test(ch)) { const m = /^\d+(\.\d+)?/.exec(src.slice(i)); out.push({ t: "num", v: Number(m[0]) }); i += m[0].length; continue; }
    const fn = /^[A-Z_]+(?=\()/.exec(src.slice(i));
    if (fn) { out.push({ t: "fn", v: fn[0] }); i += fn[0].length; continue; }
    if (/^(TRUE|FALSE)\b/.test(src.slice(i))) { const m = /^(TRUE|FALSE)/.exec(src.slice(i)); out.push({ t: "bool", v: m[0] === "TRUE" }); i += m[0].length; continue; }
    const ref = re.exec(src.slice(i));
    if (ref && ref[0]) { out.push({ t: "ref", sheet: ref[1] || null, c1: colOf(ref[2]), r1: ref[3] ? +ref[3] : null, c2: ref[4] ? colOf(ref[4]) : null, r2: ref[5] ? +ref[5] : null, range: ref[0].includes(":") }); i += ref[0].length; continue; }
    const op = /^(<>|<=|>=|[=<>+\-&(),])/.exec(src.slice(i));
    if (op) { out.push({ t: "op", v: op[0] }); i += op[0].length; continue; }
    throw new Error("계산기가 모르는 글자: " + src.slice(i, i + 20));
  }
  return out;
}

function parse(src) {
  const tk = tokens(src); let p = 0;
  const peek = (v) => tk[p] && tk[p].t === "op" && tk[p].v === v;
  const eat = (v) => { if (!peek(v)) throw new Error("수식의 꼴이 맞지 않음(" + v + " 가 있어야 함): " + src); p++; };
  const primary = () => {
    const t = tk[p++];
    if (!t) throw new Error("수식이 끊김: " + src);
    if (t.t === "num" || t.t === "str" || t.t === "bool") return { k: "lit", v: t.v };
    if (t.t === "ref") return { k: "ref", ...t };
    if (t.t === "fn") { eat("("); const args = []; if (!peek(")")) { args.push(cmp()); while (peek(",")) { p++; args.push(cmp()); } } eat(")"); return { k: "fn", name: t.v, args }; }
    if (t.t === "op" && t.v === "(") { const e = cmp(); eat(")"); return e; }
    if (t.t === "op" && t.v === "-") return { k: "bin", op: "-", a: { k: "lit", v: 0 }, b: primary() };
    throw new Error("수식의 꼴이 맞지 않음: " + src);
  };
  const add = () => { let a = primary(); while (peek("+") || peek("-")) { const op = tk[p++].v; a = { k: "bin", op, a, b: primary() }; } return a; };
  const cat = () => { let a = add(); while (peek("&")) { p++; a = { k: "bin", op: "&", a, b: add() }; } return a; };
  function cmp() { let a = cat(); while (["=", "<>", "<", ">", "<=", ">="].some(peek)) { const op = tk[p++].v; a = { k: "bin", op, a, b: cat() }; } return a; }
  const tree = cmp();
  if (p !== tk.length) throw new Error("수식 끝에 남은 것이 있음: " + src);
  return tree;
}

// sheets: { 장 이름: 줄의 배열(값이나 '=수식') }
export function miniSheet(sheets) {
  const serial = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 86400000) + 25569;
  const cache = new Map();
  const raw = (sheet, r, c) => { const row = (sheets[sheet] || [])[r - 1]; const v = row ? row[c - 1] : ""; return v == null ? "" : v; };
  const value = (sheet, r, c) => {
    const key = sheet + "!" + r + "," + c;
    if (cache.has(key)) { const v = cache.get(key); if (v === undefined) throw new Error("수식이 돌고 돎: " + key); return v; }
    const v = raw(sheet, r, c);
    if (typeof v !== "string" || !v.startsWith("=")) return v;
    cache.set(key, undefined);
    const out = ev(parse(v.slice(1)), sheet);
    cache.set(key, out);
    return out;
  };
  const num = (v) => (v === "" ? 0 : typeof v === "number" ? v : v === true ? 1 : v === false ? 0 : isNaN(Number(v)) ? ERR : Number(v));
  const cells = (ref, here) => {
    const sheet = ref.sheet || here, rows = (sheets[sheet] || []).length;
    const r1 = ref.r1 || 1, r2 = ref.range ? (ref.r2 || rows) : r1, c2 = ref.range ? ref.c2 : ref.c1;
    const out = [];
    for (let r = r1; r <= r2; r++) { const line = []; for (let c = ref.c1; c <= c2; c++) line.push(value(sheet, r, c)); out.push(line); }
    return out;
  };
  const same = (a, b) => (typeof a === "string" && typeof b === "string" ? a.toLowerCase() === b.toLowerCase() : a === b);
  const test = (cell, crit) => {
    if (typeof crit === "string") {
      const m = /^(<>|<=|>=|<|>|=)(.*)$/.exec(crit);
      if (m) {
        const n = m[2] !== "" && !isNaN(Number(m[2])) ? Number(m[2]) : null;
        if (m[1] === "<>") return n !== null ? cell !== n : !same(String(cell), m[2]);
        if (m[1] === "=") return n !== null ? cell === n : same(String(cell), m[2]);
        if (n === null || typeof cell !== "number") return false; // 크기 견주기는 숫자 칸만
        return m[1] === "<" ? cell < n : m[1] === ">" ? cell > n : m[1] === "<=" ? cell <= n : cell >= n;
      }
      return crit === "" ? cell === "" : same(String(cell), crit);
    }
    return cell === crit;
  };
  function ev(n, here) {
    if (n.k === "lit") return n.v;
    if (n.k === "ref") return n.range ? cells(n, here) : value(n.sheet || here, n.r1, n.c1);
    if (n.k === "bin") {
      const a = ev(n.a, here), b = ev(n.b, here);
      if (a === ERR || b === ERR) return ERR;
      if (n.op === "&") return String(a) + String(b);
      if (n.op === "+" || n.op === "-") { const x = num(a), y = num(b); return x === ERR || y === ERR ? ERR : n.op === "+" ? x + y : x - y; }
      const blank = (v) => v === "" ;
      const eq = blank(a) && blank(b) ? true : blank(a) && b === 0 ? true : blank(b) && a === 0 ? true : same(a, b);
      if (n.op === "=") return eq;
      if (n.op === "<>") return !eq;
      const x = num(a), y = num(b);
      return n.op === "<" ? x < y : n.op === ">" ? x > y : n.op === "<=" ? x <= y : x >= y;
    }
    const A = n.args;
    switch (n.name) {
      case "IF": { const c = ev(A[0], here); if (c === ERR) return ERR; return c ? ev(A[1], here) : A[2] ? ev(A[2], here) : false; }
      case "OR": { for (const a of A) { const v = ev(a, here); if (v === ERR) return ERR; if (v) return true; } return false; }
      case "DATE": return serial(ev(A[0], here), ev(A[1], here), ev(A[2], here));
      case "IFERROR": { const v = ev(A[0], here); return v === ERR ? ev(A[1], here) : v; }
      case "VLOOKUP": { const key = ev(A[0], here), table = ev(A[1], here), col = ev(A[2], here); if (key === "") return ERR; const row = table.find((r) => same(r[0], key)); return row ? row[col - 1] : ERR; }
      case "COUNTIFS": {
        const pairs = []; for (let i = 0; i < A.length; i += 2) pairs.push([ev(A[i], here).map((r) => r[0]), ev(A[i + 1], here)]);
        let count = 0; const len = Math.max(...pairs.map((q) => q[0].length));
        for (let i = 0; i < len; i++) if (pairs.every(([col, crit]) => test(col[i] == null ? "" : col[i], crit))) count++;
        return count;
      }
      default: throw new Error("계산기가 모르는 함수: " + n.name);
    }
  }
  return { value, serial, check: (formula) => parse(formula.slice(1)) };
}
