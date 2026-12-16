// 안내 화면(대여 안내와 세 토막, 자주 묻는 질문, 매장 피팅 예약)을 화면이 쓸 꼴로 셈한다.
// 글은 src/_data/guide.json, 규정의 값은 terms.json, 매장과 연락처는 site.json 에서 온다.
// 규칙(docs/설계/문구초안.md 맨 위): 값이 비어 있는 줄은 빠진다. 줄이 다 빠진 칸은 칸째로 빠진다.
//   칸이 둘이 안 되는 토막 화면, 질문이 셋이 안 되는 자주 묻는 질문, 주소와 시간이 없는 매장 화면은 페이지째로 생기지 않는다.
// 틀(src/*.njk)은 여기서 나온 것을 그리기만 한다. 검사와 여는 날 점검(scripts/check-open.mjs)도 이 셈을 그대로 쓴다.
import { readFileSync } from "node:fs";

const read = (f) => JSON.parse(readFileSync(new URL(`../_data/${f}`, import.meta.url), "utf8"));
const PART_MIN = 2; // 토막 화면이 서는 데 필요한 칸 수
const FAQ_MIN = 3; // 자주 묻는 질문 화면이 서는 데 필요한 질문 수

const get = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
const filled = (x) => x !== null && x !== undefined && x !== "" && x !== false;
const won = (n) => Number(n).toLocaleString("ko-KR") + "원";

// 글 속의 {a.b} 를 값으로 바꾼다. 값이 하나라도 비어 있으면 null(그 줄을 쓰지 않는다).
export function fill(text, ctx) {
  let ok = true;
  const out = text.replace(/\{([a-zA-Z0-9_.]+)(\|won)?\}/g, (_, path, asWon) => {
    const val = get(ctx, path);
    if (!filled(val)) { ok = false; return ""; }
    return asWon ? won(val) : String(val);
  });
  return ok ? out : null;
}

// 소비자분쟁해결기준(단기 물품대여서비스업)에서 손님 사정으로 취소할 때 대여 값에서 빼는 비율(docs/조사/법과표기.md 4-3).
// '한 달 전까지'는 가장 짧은 달로 쳐서 28일 전부터 모두 돌려주는 것으로 본다(손님에게 유리한 쪽).
export const standardKeep = (daysBefore) => (daysBefore >= 28 ? 0 : daysBefore >= 15 ? 10 : daysBefore >= 7 ? 30 : daysBefore >= 3 ? 50 : daysBefore >= 1 ? 80 : 100);
// 가게의 취소 표에서 그날 빼는 비율. rows 는 [{minDays, keep}]: '행사 minDays일 전까지 취소하면 keep% 를 뺀다'.
export function keepOn(rows, daysBefore) {
  const hit = [...rows].sort((a, b) => b.minDays - a.minDays).find((r) => daysBefore >= r.minDays);
  return hit ? hit.keep : 100;
}

export function buildGuide({ sample, site, terms, nav, standingClothes, categoryLists, anyBuy, anyBuyButton, applyReady }) {
  const g = read("guide.json");
  const F = g.frames;
  const rows = terms.schedule.rows || [];
  const cancelRows = [...(terms.cancel.rows || [])].sort((a, b) => b.minDays - a.minDays);
  const phone = site.contact.phone;
  const hasContact = !!(phone || site.contact.kakaoUrl);
  const storeOn = !!(site.store.open && site.store.address && site.store.hours && (site.store.bookingUrl || phone));

  // 받는 날과 돌려주는 날의 보기 한 줄(표의 첫 줄로 만든다. 홈의 세 걱정과 상세, 자주 묻는 질문이 같은 줄을 쓴다)
  const first = rows[0];
  const example = first ? fill(terms.delivery.parcel && first.parcel ? F.scheduleExample : F.scheduleExamplePickup, first) : null;

  const ctx = {
    ...terms,
    schedule: { ...terms.schedule, example },
    store: site.store,
    contact: site.contact,
    shop: { host: new URL(site.shop.cafe24).host },
  };
  const flags = {
    store: storeOn,
    parcel: terms.delivery.parcel === true,
    noParcel: terms.delivery.parcel === false,
    deposit: terms.deposit.on === true,
    noDeposit: terms.deposit.on === false,
    cancel: cancelRows.length > 0,
    cancel24: cancelRows.length > 0 && terms.cancel.within24h === true,
    contact: hasContact,
    buy: anyBuy,
    buyButton: anyBuyButton === true, // '구매하기' 단추가 한 벌에라도 서 있을 때(카페24 상품 번호가 있는 옷)
    booking: !!site.store.bookingUrl,
    phoneBooking: !site.store.bookingUrl && !!phone,
  };

  // 줄: 글자만 적은 것과 { t, when, soft, tail } 을 함께 받는다
  const lines = (list = []) =>
    list
      .map((l) => (typeof l === "string" ? { t: l } : l))
      .filter((l) => !l.when || flags[l.when])
      .map((l) => ({ t: fill(l.t, ctx), soft: !!l.soft, tail: !!l.tail }))
      .filter((l) => l.t);
  const keepTails = (ls) => (ls.some((l) => !l.tail) ? ls : []);

  function section(s, pageKey) {
    const out = { id: s.id, title: s.title || g.common.askTitle, kind: s.kind || "lines", ask: !!s.ask && hasContact, links: s.links || [], pageKey };
    const ls = lines(s.lines);
    if (out.kind === "ask") return hasContact ? out : null;
    if (out.kind === "request") return applyReady ? out : null; // 취소와 바꾸기 칸: 신청서가 서 있을 때만(글과 틀은 apply.json, gsec.njk)
    if (out.kind === "steps") {
      out.steps = s.steps.map((st) => ({ t: st.t, more: st.more ? fill(st.more, ctx) : null }));
      return out;
    }
    if (out.kind === "schedule") {
      if (!rows.length) return null;
      out.boxes = rows.map((r) => ({
        title: fill(F.scheduleBox, r),
        rows: ["parcel", "pickup", "back"].filter((k) => filled(r[k]) && (k !== "parcel" || flags.parcel)).map((k) => ({ k: F.scheduleCols[k], v: r[k] })),
      }));
      out.lines = ls;
      return out;
    }
    if (out.kind === "cancel") {
      if (!cancelRows.length) return null;
      out.caption = F.cancelCaption;
      out.cols = F.cancelCols;
      out.table = cancelRows.map((r) => ({
        when: r.minDays === 0 ? F.cancelDay : r.minDays === 1 ? F.cancelUntil1 : F.cancelUntil.replace("{n}", r.minDays),
        refund: r.keep === 0 ? F.refundAll : r.keep >= 100 ? F.refundNone : F.refundPart.replace("{keep}", r.keep),
      }));
      out.lines = ls;
      return out;
    }
    if (out.kind === "parts") {
      out.parts = s.parts; // 서 있는 토막만 남기는 일은 아래에서(토막이 서는지 먼저 알아야 해서)
      return out;
    }
    if (out.kind === "kv") {
      out.rows = s.rows.map((r) => ({ k: r.k, v: fill(r.v, ctx) })).filter((r) => r.v);
      return out.rows.length ? out : null;
    }
    if (out.kind === "photos") {
      out.photos = site.store.photos || [];
      return out.photos.length ? out : null;
    }
    if (out.kind === "reserve") {
      out.lines = keepTails(ls);
      if (!out.lines.length) return null;
      if (site.store.bookingUrl) out.button = { name: s.button, url: site.store.bookingUrl, out: true };
      else if (phone) out.button = { name: s.callButton, url: `tel:${phone}` };
      return out;
    }
    if (out.kind === "way") {
      out.lines = keepTails(ls);
      if (!out.lines.length) return null;
      if (site.store.mapUrl) out.map = { name: s.mapButton, url: site.store.mapUrl };
      return out;
    }
    out.lines = keepTails(ls);
    return out.lines.length || out.ask ? out : null;
  }
  const counts = (s) => s.kind !== "ask" && s.kind !== "request" && !(s.kind === "lines" && !s.lines.length); // 글이 든 칸만 센다(물어보기만 있는 칸은 세지 않음)

  // 1. 글을 채운다
  const rental = { key: "rental", url: "/rental/", title: g.rental.title, lead: g.rental.lead, sections: g.rental.sections.map((s) => section(s, "rental")).filter(Boolean) };
  const parts = g.parts.map((p) => {
    const sections = p.sections.map((s) => section(s, p.key)).filter(Boolean);
    return { key: p.key, url: p.url, title: p.title, sections, on: sections.filter(counts).length >= PART_MIN };
  });
  const faqItems = new Map();
  const groups = g.faq.groups
    .map((gr) => ({
      id: gr.id,
      title: gr.title,
      items: gr.items
        .map((it) => ({ id: it.id, q: it.q, a: keepTails(lines(it.a)).map((l) => l.t), links: it.links || [] }))
        .filter((it) => it.a.length),
    }))
    .filter((gr) => gr.items.length);
  for (const gr of groups) for (const it of gr.items) faqItems.set(it.id, it);
  const faq = { key: "faq", url: "/faq/", title: g.faq.title, groups, count: faqItems.size, on: faqItems.size >= FAQ_MIN };
  const store = { key: "store", url: "/store/", title: g.store.title, lead: g.store.lead, goTitle: g.store.goTitle, on: storeOn, sections: storeOn ? g.store.sections.map((s) => section(s, "store")).filter(Boolean) : [] };

  // 2. 어느 페이지가 서는지: 대여 안내는 늘 선다(걸음은 '신청을 먼저 받는다'는 기본값, 결제 글은 확정 사실로 쓴 것). 나머지는 위의 규칙대로.
  const computed = { rental: true, faq: faq.on, store: store.on, ...Object.fromEntries(parts.map((p) => [p.key, p.on])) };
  const known = new Map();
  for (const i of nav.clothes) known.set(i.key, { name: i.name, url: i.url, on: standingClothes.has(i.key) });
  for (const i of [...nav.guide, ...nav.legal]) known.set(i.key, { name: i.name, url: i.url, on: i.key in computed ? computed[i.key] : !!i.ready });
  for (const p of parts) known.set(p.key, { name: p.title, url: p.url, on: p.on });

  // 3. 다른 페이지로 가는 길: 그 페이지가 서 있을 때만 남긴다
  const link = (l, pageKey) => {
    const k = known.get(l.to);
    if (!k || !k.on || (l.to === pageKey && !l.hash)) return null;
    return { name: l.see ? F.see.replace("{name}", k.name) : k.name, url: k.url + (l.hash ? "#" + l.hash : "") };
  };
  const finish = (sections, pageKey) =>
    sections
      .map((s) => {
        const out = { ...s, links: s.links.map((l) => link(l, pageKey)).filter(Boolean) };
        if (s.kind === "parts") out.parts = s.parts.map((p) => ({ ...p, url: known.get(p.to).url, on: known.get(p.to).on })).filter((p) => p.on);
        return out;
      })
      .filter((s) => s.kind !== "parts" || s.parts.length || s.links.length);
  rental.sections = finish(rental.sections, "rental");
  rental.toc = rental.sections.map((s) => ({ id: s.id, title: s.title }));
  for (const p of parts) p.sections = finish(p.sections, p.key);
  store.sections = finish(store.sections, "store");
  for (const it of faqItems.values()) it.links = it.links.map((l) => link(l, "faq")).filter(Boolean);
  const byEvent = Object.fromEntries(Object.entries(g.faq.byEvent).map(([ev, ids]) => [ev, ids.map((id) => faqItems.get(id)).filter(Boolean)]));

  return {
    common: g.common,
    flags,
    computed,
    example,
    rental,
    parts,
    partPages: parts.filter((p) => p.on),
    faq,
    faqPages: faq.on ? [faq] : [],
    faqByEvent: byEvent,
    store,
    storePages: store.on ? [store] : [],
    go: categoryLists,
    // 홈의 세 걱정에 붙는 약속(가족이 정한 값이 있을 때만): 안 맞을 때, 더럽혔을 때, 제때 받을 수 있을지
    // 옷 상세의 '대여할 때 알아 둘 것'에 덧붙는 줄(택배비, 취소)
    productRent: lines(g.productRent).map((l) => l.t),
    worryValues: [fill("{fit.promise}", ctx), fill("{damage.free}", ctx), example],
    sample,
  };
}
