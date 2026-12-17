// 사이트 밖에서 쓰는 글 두 가지를 셈한다(D5b): 매장용 한 장 대여 확인서(slip)와 코디업 카페24 쇼핑몰에 넣을 글(shop).
// 글은 src/_data/handout.json, 값은 site.json 과 terms.json, 취소 표와 처리방침의 칸은 약관 셈(legal.js)에서 나온 것을 그대로 쓴다
// (사이트의 약관과 한 글자도 다르지 않게 하려는 것). 뽑는 도구는 scripts/make-handout.mjs, 검사는 scripts/check-handout.mjs.
// 약관과 같은 규칙: 줄을 빼고 내보내지 않는다. 아래 가운데 하나라도 걸리면 그 글은 뽑히지 않고 까닭(why)만 나온다.
//   - 글 속의 {자리}에 들어갈 값이 비어 있음        - 그 글이 기대는 약관(대여 약관, 개인정보처리방침)이 서지 않음
//   - 취소 표가 비어 있음
// 값을 지어 채우지 않는다.
import { readFileSync } from "node:fs";

const read = (f) => JSON.parse(readFileSync(new URL(`../_data/${f}`, import.meta.url), "utf8"));
const get = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
const empty = (x) => x === null || x === undefined || x === "" || x === false || (Array.isArray(x) && !x.length);
const won = (n) => Number(n).toLocaleString("ko-KR") + "원";
// 약관 셈이 만든 HTML 조각을 글자로 되돌린다(<strong> 을 떼고 &amp; 를 되돌림)
const plain = (html) => String(html || "").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export const noBold = (t) => t.replace(/\*\*(.+?)\*\*/g, "$1");

export function buildHandout({ site, terms, legal }) {
  const h = read("handout.json");
  const doc = (key) => legal.docs.find((d) => d.key === key);
  const rental = doc("rental-terms");
  const privacy = doc("privacy");
  const host = new URL(site.url).host;
  const ctx = {
    ...terms,
    company: site.company,
    store: site.store,
    site: { name: site.name, host },
    shop: { host: new URL(site.shop.cafe24).host },
    doc: { rentalUrl: host + rental.url, privacyUrl: host + privacy.url },
  };
  const flags = { parcel: terms.delivery.parcel === true, overseas: terms.privacy.overseas === true };
  const live = (x) => !x.when || flags[x.when];

  // 까닭을 모으는 통. 같은 까닭은 한 번만.
  const bag = () => {
    const list = [];
    return { list, add: (w) => { if (!list.includes(w)) list.push(w); } };
  };
  const label = (path) => h.labels[path] || (terms._ask[path] ? `${terms._ask[path][0]} (정${terms._ask[path][1]})` : path);
  const fill = (t, why) =>
    t.replace(/\{([a-zA-Z0-9_.]+)(\|won)?\}/g, (_, path, asWon) => {
      const val = get(ctx, path);
      if (empty(val)) { why.add(h.why.missing.replace("{label}", label(path)).replace("{path}", path)); return ""; }
      return asWon ? won(val) : String(val);
    });
  const needDoc = (d, why) => {
    if (d.on) return;
    const parts = [];
    if (d.missing.length) parts.push(h.why.docMissing.replace("{n}", d.missing.length));
    if (d.noDate) parts.push(h.why.docNoDate);
    if (d.noReview) parts.push(h.why.docNoReview);
    for (const b of d.broken) parts.push(b.why);
    why.add(h.why.doc.replace("{name}", d.name).replace("{why}", parts.join(", ")));
  };

  // 취소 표: 대여 약관 제13조가 그린 표를 그대로 가져온다
  const cancelTable = rental.sections.flatMap((s) => s.blocks).flatMap((b) => b.items || []).map((i) => i.table).find((t) => t && t.key) || null;
  const cancelRows = cancelTable ? cancelTable.rows.map((r) => r.map(plain)) : [];
  const needCancel = (why) => { if (!cancelRows.length) why.add(h.why.noCancel); };

  // 확인서와 카페24 의 대여 요약이 함께 쓰는 줄
  const rules = (why) =>
    h.slip.rules.map((r) => {
      const out = { from: r.from, t: fill(r.t, why) };
      if (r.auto === "cancel") { needCancel(why); out.table = { cols: cancelTable ? cancelTable.cols : [], rows: cancelRows }; }
      return out;
    });

  // ① 매장용 대여 확인서
  const sw = bag();
  needDoc(rental, sw);
  needDoc(privacy, sw);
  const slip = {
    file: h.slip.file,
    title: fill(h.slip.title, sw),
    sample: h.slip.sample,
    fields: h.slip.fields.filter(live),
    fieldsNote: h.slip.fieldsNote,
    rules: rules(sw),
    sign: h.slip.sign,
    privacy: h.slip.privacy.filter(live).map((l) => fill(l.t, sw)),
    copies: h.slip.copies,
    company: fill(h.slip.company, sw),
  };
  slip.why = sw.list;
  slip.on = !sw.list.length;

  // ② 카페24 에 넣을 글. 칸마다 따로 뽑힌다(사업자 정보는 약관이 서기 전에도 값만 있으면 뽑힘)
  const rowsText = (rows, why) => rows.map(([k, val]) => `${k}: ${fill(val, why)}`);
  const tableText = (t) => t.rows.map((r) => `- ${r.map(plain).join(": ")}`);
  const blockText = (b) => {
    if (b.type === "p") return [plain(b.html)];
    if (b.type === "table") return tableText(b.table);
    if (b.type === "ol" || b.type === "ul") return b.items.flatMap((i, n) => [`${b.type === "ol" ? `${n + 1}.` : "-"} ${plain(i.html)}`, ...(i.sub || []).map((s) => `  - ${plain(s)}`), ...(i.table ? tableText(i.table) : [])]);
    throw new Error(`넣을 글: 글자로 옮길 줄 모르는 칸 '${b.type}'`);
  };
  const parts = h.shop.parts.map((p) => {
    const why = bag();
    const lines = [];
    if (p.key === "company") lines.push(...rowsText(p.rows, why));
    if (p.key === "rental") {
      needDoc(rental, why);
      lines.push(fill(p.head, why), "");
      rules(why).forEach((r, i) => {
        lines.push(`${i + 1}. ${noBold(r.t)}`);
        if (r.table) for (const row of r.table.rows) lines.push(`   - ${row.join(": ")}`);
      });
    }
    if (p.key === "privacy") {
      needDoc(privacy, why);
      for (const id of p.sections) {
        const s = privacy.sections.find((x) => x.id === id);
        if (!s) { if (id !== "overseas" || flags.overseas) why.add(h.why.noSection.replace("{id}", id)); continue; }
        if (lines.length) lines.push("");
        lines.push(s.title.replace(/^\d+\.\s*/, ""), ...s.blocks.flatMap(blockText));
      }
    }
    if (p.key === "compare") {
      needDoc(rental, why);
      needCancel(why);
      lines.push(...rowsText(p.rows, why), `${p.cancel}:`, ...cancelRows.map((r) => `   - ${r.join(": ")}`));
    }
    return { key: p.key, title: p.title, where: p.where, text: lines.join("\n"), why: why.list, on: !why.list.length };
  });
  const lw = bag();
  const shop = { file: h.shop.file, title: fill(h.shop.title, lw), sample: h.shop.sample, lead: h.shop.lead, notYet: h.shop.notYet, whereLabel: h.shop.whereLabel, parts, on: parts.some((p) => p.on) };

  return { slip, shop };
}
