// 대여 예약 신청서(/apply/)와 '신청을 받았어요'(/apply/done/), '신청한 뒤'의 취소와 바꾸기 칸을 화면이 쓸 꼴로 셈한다.
// 글은 src/_data/apply.json, 규정의 값은 terms.json, 옷은 catalog 에서 온다. 무엇을 보내는지는 docs/설계/신청서.md.
// 신청서가 서는 때(applyStatus): 대여 되는 옷이 한 벌이라도 있고, 손님이 연락할 곳(전화나 카카오톡)이 있고,
//   개인정보처리방침과 대여 약관 화면이 서 있을 때. 하나라도 빠지면 페이지가 생기지 않고 상세의 '대여 예약 신청' 단추도 나오지 않는다.
//   (개인정보를 받는 화면을 처리방침 없이 내보내지 않으려는 것. 보내기에 실패했을 때 갈 곳이 없는 일도 막는다.)
// 신청 받는 주소(RESERVE_ENDPOINT)가 없으면 '복사해 보내기'로만 돈다. 있으면 그리로 보내고, 실패하면 '복사해 보내기'로 간다.
import { readFileSync } from "node:fs";
import { fill } from "./guide.js";

const read = (f) => JSON.parse(readFileSync(new URL(`../_data/${f}`, import.meta.url), "utf8"));

export function applyStatus({ nav, products, site, legal, terms, endpoint }) {
  const why = [];
  const page = nav.flow.find((i) => i.key === "apply");
  if (!page || !page.ready) why.push("신청서 페이지를 아직 만들지 않음(nav.json 의 flow)");
  if (!products.some((p) => p.rentOn && p.status === "show")) why.push("대여 되는 옷이 한 벌도 없음(옷 데이터의 rent.on. 정11)");
  if (!site.contact.phone && !site.contact.kakaoUrl) why.push("손님이 연락할 곳이 없음(전화번호나 카카오톡 채널. 신청을 보내지 못했을 때 갈 곳. 정3, 정28)");
  if (!legal.computed.privacy) why.push("개인정보처리방침 화면이 서지 않음(개인정보를 받는 화면이라 방침이 먼저 있어야 함)");
  if (!legal.computed["rental-terms"]) why.push("대여 약관 화면이 서지 않음(확인 걸음의 대여 규정 요약이 약관의 값을 씀)");
  if (endpoint && /(^|\.)google\.com$/.test(hostOf(endpoint)) && terms.privacy.overseas !== true) why.push("신청 받는 주소가 구글인데 처리방침의 나라 밖 보관 칸(terms.json 의 privacy.overseas)이 켜져 있지 않음(정81)");
  return { on: why.length === 0, why };
}
function hostOf(u) { try { return new URL(u).host; } catch { return ""; } }

export function buildApply({ status, site, terms, legal, guide, products, endpoint }) {
  const t = read("apply.json");
  if (!status.on) return { on: false, why: status.why, pages: [], donePages: [], request: null };
  const ctx = { ...terms, contact: site.contact };
  const rentable = products.filter((p) => p.rentOn && p.status === "show");
  const via = site.contact.kakaoUrl ? "kakao" : "phone"; // 복사한 글을 어디로 보내라고 말할지(문자를 받을 수 있는 번호인지는 모른다. 정83)
  const flags = {
    parcel: terms.delivery.parcel === true,
    noParcel: terms.delivery.parcel !== true,
    pickup: !!guide.flags.store,
    shoes: rentable.some((p) => p.notice === "shoes"),
    overseas: terms.privacy.overseas === true,
    copyOnly: !endpoint,
    ad: terms.privacy.adSms === true,
  };
  const live = (x) => !x.when || flags[x.when];
  const methods = [flags.pickup && { key: "pickup", name: t.method.pickup }, flags.parcel && { key: "parcel", name: t.method.parcel }].filter(Boolean);

  const privacyRows = t.privacy.rows.filter(live).map((r) => ({ k: r.k, v: r.parts ? r.parts.filter(live).map((x) => x.t).join(", ") : fill(r.v, ctx) })).filter((r) => r.v);
  const privacyLines = t.privacy.lines.filter(live).map((l) => fill(l.t, ctx)).filter(Boolean);
  const cancel = guide.rental.sections.find((s) => s.kind === "cancel") || null;
  const rules = t.confirm.rules.map((l) => fill(l, ctx)).filter(Boolean);
  const doc = (key) => legal.docs.find((d) => d.key === key);
  const link = (key) => ({ name: doc(key).name, url: doc(key).url });
  const afterPage = guide.partPages.find((p) => p.key === "rental-after") || null;

  // 스크립트가 읽는 값(페이지에 JSON 으로 들어간다). 옷은 대여 되는 것만, 호수는 대여 되는 호수만.
  const cfg = {
    endpoint: endpoint || "",
    doneUrl: "/apply/done/",
    maxItems: t.maxItems,
    rushDays: Number.isInteger(terms.booking.rushDays) ? terms.booking.rushDays : null,
    via,
    methods,
    docs: { privacy: doc("privacy").effective, rental: doc("rental-terms").effective },
    products: rentable.map((p) => ({
      id: p.id, name: p.name, url: p.url, cat: p.category.name, notice: p.notice,
      thumb: p.card ? p.card.src : "",
      colors: p.colors,
      sizes: p.sizes.filter((s) => s.rent).map((s) => ({ key: s.key, name: s.name })),
    })),
    t: {
      summary: t.summary, row: t.items.row, remove: t.items.remove, removed: t.items.removed, addMax: t.items.addMax.replace("{n}", t.maxItems),
      productPick: t.items.productPick, sizeUnknown: t.items.sizeUnknown, weekdays: t.date.weekdays, dateShow: t.date.show,
      labels: t.confirm.labels, itemLine: t.confirm.itemLine, sending: t.confirm.sending,
      text: t.text, errors: t.errors, copied: t.copy.copied[via], copyNo: t.copy.copyNo, noLine: t.copy.noLine,
      copyTitle: t.copy.title, copyTitleFail: t.copy.titleFail, copyLead: t.copy.lead[via], copyLeadFail: t.copy.leadFail[via],
    },
  };
  const R = t.request;
  const request = {
    ...R,
    cfg: { endpoint: endpoint || "", sending: R.sending, ok: R.ok, text: R.text, errors: R.errors, copied: t.copy.copied[via], copyNo: t.copy.copyNo, copyLead: R.copyLead[via], copyLeadFail: R.copyLeadFail[via] },
    sendName: endpoint ? R.send : R.sendCopy,
    copy: { textLabel: t.copy.textLabel, copy: t.copy.copy, kakao: t.copy.kakao, phone: site.contact.phone ? t.copy.phone.replace("{phone}", site.contact.phone) : null },
  };

  const page = {
    url: "/apply/",
    title: t.title,
    stepsLabel: t.stepsLabel,
    steps: endpoint ? t.steps : t.stepsCopy,
    lead: t.lead.map((l) => fill(l, ctx)).filter(Boolean),
    flags, methods, cfg,
    privacy: { title: t.privacy.title, rows: privacyRows, lines: privacyLines, more: { name: t.privacy.more, url: doc("privacy").url } },
    confirm: {
      ...t.confirm,
      title: endpoint ? t.confirm.title : t.confirm.titleCopy,
      send: endpoint ? t.confirm.send : t.confirm.sendCopy,
      rules, cancel,
      rulesMore: { name: t.confirm.rulesMore, url: doc("rental-terms").url },
    },
    copy: { ...t.copy, phone: site.contact.phone ? t.copy.phone.replace("{phone}", site.contact.phone) : null, after: afterPage ? { name: t.copy.after, url: afterPage.url } : null },
    t,
  };
  const done = {
    url: "/apply/done/",
    ...t.done,
    lines: t.done.lines.map((l) => fill(l, ctx)).filter(Boolean),
    after: afterPage ? { name: t.done.after, url: afterPage.url + "#request" } : null,
  };
  return { on: true, why: [], pages: [page], donePages: [done], request, links: { privacy: link("privacy"), rental: link("rental-terms") } };
}
