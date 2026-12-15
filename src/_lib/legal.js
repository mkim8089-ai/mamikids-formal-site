// 약관 셋(이용약관, 대여 약관, 개인정보처리방침)을 화면이 쓸 꼴로 셈한다.
// 글은 src/_data/legal/ 의 파일 셋, 숫자와 표는 대여 규정 파일(src/_data/terms.json), 회사 정보는 site.json 에서 온다.
// 안내 화면(guide.js)과 다른 점: 약관은 줄을 빼고 내보내지 않는다. 아래 가운데 하나라도 걸리면 그 약관은 페이지째로 생기지 않는다.
//   - 글 속의 {자리}에 들어갈 값이 하나라도 비어 있음            - need 에 적힌 값(예, 아니오로 답하는 것과 표)이 비어 있음
//   - 시행일(effective)이 없음                                   - 대표가 읽고 좋다고 한 날(reviewed)이 없음
//   - assume 이 어긋남(글이 바탕으로 삼은 것과 대표가 고른 것이 다름. 글을 고쳐야 함)
// 틀(src/legal.njk)은 여기서 나온 것을 그리기만 한다. 검사(scripts/check-legal.mjs)와 여는 날 점검(scripts/check-open.mjs)도 이 셈을 그대로 쓴다.
import { readFileSync } from "node:fs";

const read = (f) => JSON.parse(readFileSync(new URL(`../_data/legal/${f}.json`, import.meta.url), "utf8"));
export const LEGAL_KEYS = ["terms", "rental-terms", "privacy"];
export const LEGAL_FLAGS = ["guestPay", "noGuestPay", "adSms", "sms", "overseas", "analytics"];
export const LEGAL_AUTO = ["schedule", "cancel", "cancelExample", "loss"];

const get = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
const empty = (x) => x === null || x === undefined || x === "" || (Array.isArray(x) && !x.length);
const won = (n) => Number(n).toLocaleString("ko-KR") + "원";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// 2027-01-15 → 2027년 1월 15일
export const dateKo = (d) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || "");
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : null;
};

export function buildLegal({ site, terms, nav, sample = false, sampleLegal = {} }) {
  const common = read("common");
  const flags = {
    guestPay: terms.contract.guestPay === true,
    noGuestPay: terms.contract.guestPay === false,
    adSms: terms.privacy.adSms === true,
    sms: terms.privacy.sms === true,
    overseas: terms.privacy.overseas === true,
    analytics: terms.privacy.analytics === true,
  };

  const docs = LEGAL_KEYS.map((key) => {
    const src = { ...read(key), ...(sample ? sampleLegal[key] || {} : {}) };
    const navItem = nav.legal.find((i) => i.key === key);
    const missing = new Set(); // 비어 있는 값의 자리(terms.json 이나 site.json 의 칸 이름)
    const ctx = {
      ...terms,
      company: site.company,
      site: { name: site.name, host: new URL(site.url).host },
      shop: { host: new URL(site.shop.cafe24).host },
      doc: { effective: dateKo(src.effective) },
    };
    // 글 속의 {a.b} 를 값으로 바꾸고 **굵게** 를 옮긴다. 비어 있는 자리는 missing 에 적는다.
    const text = (t) =>
      esc(
        t.replace(/\{([a-zA-Z0-9_.]+)(\|won)?\}/g, (_, path, asWon) => {
          const val = get(ctx, path);
          if (empty(val) || val === false) { missing.add(path); return ""; }
          return asWon ? won(val) : String(val);
        }),
      ).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    const live = (x) => typeof x === "string" || !x.when || flags[x.when];

    const table = (t) => ({
      caption: t.caption,
      cols: t.cols,
      rows: t.rows.filter((r) => Array.isArray(r) || live(r)).map((r) => (Array.isArray(r) ? r : r.cells).map(text)),
    });
    // 대여 규정 파일의 표로 만드는 것
    function auto(kind) {
      if (kind === "schedule") {
        const rows = terms.schedule.rows || [];
        return { boxes: rows.map((r) => ({ title: r.event, rows: ["parcel", "pickup", "back"].filter((k) => !empty(r[k])).map((k) => ({ k: common.scheduleCols[k], v: r[k] })) })) };
      }
      const C = common.cancel;
      const cancelRows = [...(terms.cancel.rows || [])].sort((a, b) => b.minDays - a.minDays);
      if (kind === "cancel") {
        const rows = cancelRows.map((r) => [
          r.minDays === 0 ? C.day : r.minDays === 1 ? C.until1 : C.until.replace("{n}", r.minDays),
          r.keep === 0 ? C.all : r.keep >= 100 ? C.none : C.part.replace("{keep}", r.keep),
        ]);
        if (terms.cancel.within24h === true && rows.length) {
          const full = rows.find((r) => r[1] === C.all);
          if (full) full[0] = C.or.replace("{a}", C.within24).replace("{b}", full[0]);
          else rows.unshift([C.within24, C.all]);
        }
        return { table: { caption: C.caption, cols: C.cols, rows, key: true } };
      }
      if (kind === "cancelExample") {
        // 5월 31일을 행사일로 삼아 같은 달 안에서 센다(해와 요일에 매이지 않게)
        const list = cancelRows.filter((r) => r.minDays >= 1 && r.minDays <= 30).map((r) => (r.minDays === 1 ? C.exampleItem1 : C.exampleItem.replace("{n}", r.minDays).replace("{d}", 31 - r.minDays)));
        return { html: list.length ? esc(C.example.replace("{list}", list.join(", "))) : null };
      }
      if (kind === "loss") {
        const rows = terms.contract.lossRows || [];
        if (empty(terms.contract.lossBasis)) missing.add("contract.lossBasis");
        return { table: { caption: common.loss.caption, cols: [terms.contract.lossBasis || "", common.loss.pay], rows: rows.map((r) => [esc(r.when), common.loss.cell.replace("{pct}", r.pct)]) } };
      }
      throw new Error(`약관: 모르는 표 '${kind}'`);
    }
    const item = (x) => {
      if (typeof x === "string") return { html: text(x) };
      const out = { html: x.t ? text(x.t) : null };
      if (x.sub) out.sub = x.sub.map(text);
      if (x.table) out.table = table(x.table);
      if (x.auto) Object.assign(out, auto(x.auto));
      return out;
    };
    const block = (b) => {
      if (typeof b === "string") return { type: "p", html: text(b) };
      if (b.ol || b.ul) return { type: b.ol ? "ol" : "ul", dots: !!b.dots, items: (b.ol || b.ul).filter(live).map(item).filter((i) => i.html || i.table || i.boxes) };
      if (b.table) return { type: "table", table: table(b.table) };
      if (b.cards) return { type: "cards", labels: b.cards.labels, items: b.cards.items.filter(live).map((c) => ({ title: c.title, cells: c.cells.map(text) })) };
      throw new Error(`약관 ${key}: 모르는 칸 ${JSON.stringify(b).slice(0, 60)}`);
    };

    const sections = src.sections.filter(live).map((s, i) => ({ id: s.id, title: src.numbered ? `${i + 1}. ${s.title}` : s.title, blocks: s.body.map(block) }));
    const lead = (src.lead || []).map(text);
    const closing = src.closing ? text(src.closing) : null;
    for (const p of src.need || []) if (empty(get(ctx, p))) missing.add(p);
    const broken = (src.assume || []).filter((a) => { const val = get(ctx, a.path); return !empty(val) && val !== a.is; });
    missing.delete("doc.effective");
    const noDate = !dateKo(src.effective);
    const noReview = !dateKo(src.reviewed);
    return {
      key,
      url: navItem.url,
      name: navItem.name,
      title: src.title,
      effective: src.effective,
      effectiveLine: noDate ? null : common.effective.replace("{date}", dateKo(src.effective)),
      lead,
      sections,
      closing,
      missing: [...missing],
      broken,
      noDate,
      noReview,
      recheck: src.recheck || [],
      on: !missing.size && !broken.length && !noDate && !noReview,
    };
  });

  return { docs, pages: docs.filter((d) => d.on), computed: Object.fromEntries(docs.map((d) => [d.key, d.on])), flags };
}
