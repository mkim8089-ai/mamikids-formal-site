// 틀이 읽는 값 한 묶음(v.site, v.nav, v.pages, v.bar, v.seo).
// site.json 과 nav.json 을 읽어 '지금 화면에 나올 것'을 셈한다. 값이 없는 칸, 아직 만들지 않은 페이지의 메뉴는 여기서 빠진다.
// 안내 칸 가운데 대여 안내, 자주 묻는 질문, 매장 피팅 예약은 글과 값이 있을 때 저절로 선다(src/_lib/guide.js). v.guide 가 그 화면들의 글이다.
// 옷 칸(돌복, 화동, 연주회와 콩쿨, 드레스, 정장, 구두와 소품)은 옷 데이터에서 저절로 선다(src/_lib/catalog.js).
// 약관 칸(이용약관, 대여 약관, 개인정보처리방침)은 값이 다 찼을 때만 선다(src/_lib/legal.js). v.legal 이 그 글이다.
// 신청서(/apply/)는 대여 되는 옷, 연락처, 처리방침, 대여 약관이 다 있을 때만 선다(src/_lib/apply.js). v.apply 가 그 화면의 글과 스크립트가 읽는 값이다.
// FORMAL_SAMPLE=1 이면 sample.json 의 본보기 값을 덮어쓴다(검사용. 올라가지 않음).
import { readFileSync } from "node:fs";
import { buildCatalog } from "../_lib/catalog.js";
import { buildGuide } from "../_lib/guide.js";
import { buildLegal } from "../_lib/legal.js";
import { applyStatus, buildApply } from "../_lib/apply.js";

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
const merge = (a, b) => {
  const out = { ...a };
  for (const [k, val] of Object.entries(b)) out[k] = val && typeof val === "object" && !Array.isArray(val) ? merge(a[k] || {}, val) : val;
  return out;
};

export default function () {
  const sample = process.env.FORMAL_SAMPLE === "1";
  const smp = read("./sample.json");
  let site = read("./site.json");
  const nav = read("./nav.json");
  const home = read("./home.json");
  let terms = read("./terms.json");
  if (sample) {
    site = merge(site, smp.site);
    terms = merge(terms, smp.terms);
    for (const group of [nav.guide, nav.legal]) for (const item of group) item.ready = true;
  }
  // 공정거래위원회의 사업자정보 확인 화면(사업자등록번호가 있을 때만)
  site.company.bizCheckUrl = site.company.bizNo ? `https://www.ftc.go.kr/bizCommPop.do?wrkr_no=${site.company.bizNo.replace(/\D/g, "")}` : null;
  const on = (list) => list.filter((i) => i.ready);
  const cat = buildCatalog(sample);
  const standing = new Set(cat.standing);
  const clothes = nav.clothes.filter((i) => standing.has(i.key));
  // 약관 셋: 값이 다 차고 시행일과 대표가 읽은 날이 있는 것만 선다(src/_lib/legal.js). 안내 화면에서 약관으로 가는 길도 이것을 본다.
  const legalData = buildLegal({ site, terms, nav, sample, sampleLegal: smp.legal });
  for (const item of nav.legal) item.ready = legalData.computed[item.key];
  // 안내 화면의 글을 채우고, 서는 화면만 메뉴에 올린다. 홈의 세 걱정에 붙는 약속도 같은 값에서 나온다.
  // 신청서가 서는지 먼저 셈한다('신청한 뒤'의 취소와 바꾸기 칸, 상세의 '대여 예약 신청' 단추가 이것을 본다).
  const endpoint = (process.env.RESERVE_ENDPOINT || "").trim();
  const applyState = applyStatus({ nav, products: cat.products, site, legal: legalData, terms, endpoint });
  for (const item of nav.flow) if (item.key === "apply") item.ready = applyState.on;
  const guideData = buildGuide({ sample, site, terms, nav, standingClothes: standing, categoryLists: cat.categoryLists, anyBuy: cat.products.some((p) => p.buyOn), anyBuyButton: cat.products.some((p) => p.buyUrl && !p.soon), applyReady: applyState.on });
  const applyData = buildApply({ status: applyState, site, terms, legal: legalData, guide: guideData, products: cat.products, endpoint });
  for (const item of nav.guide) if (item.key in guideData.computed) item.ready = guideData.computed[item.key];
  home.worries.items.forEach((w, i) => (w.value = guideData.worryValues[i]));
  const guide = on(nav.guide);
  const legal = on(nav.legal);
  const byKey = Object.fromEntries([...clothes, ...guide, ...legal].map((i) => [i.key, i]));

  // 휴대폰 아래 띠: 전화, 카카오톡, 대여 안내, 매장 피팅 예약 가운데 있는 것만. 한두 칸만 남으면 띠를 숨긴다(문구초안 2-6).
  const bar = [];
  if (site.contact.phone) bar.push({ kind: "phone", href: `tel:${site.contact.phone}` });
  if (site.contact.kakaoUrl) bar.push({ kind: "kakao", href: site.contact.kakaoUrl, out: true });
  for (const g of guide.filter((i) => i.bar)) bar.push({ name: g.name, href: g.url });

  // 검색 결과에 뜨는 제목과 설명(seo.json). 옷 목록과 옷 상세의 것은 옷 데이터가 있어야 해서 catalog 가 만든다.
  const seoDraft = read("./seo.json");
  const seo = {};
  for (const p of seoDraft.pages) {
    let title = p.title;
    let description = p.description;
    if (p.key === "home") {
      // titleAlt[0]: 돌복 메뉴가 서지 않았을 때 / descriptionAlt[0]: 행사 메뉴가 하나도 서지 않았을 때
      if (!byKey.dol) title = p.titleAlt[0].title;
      if (!byKey.dol && !byKey.hwadong && !byKey.concert) description = p.descriptionAlt[0].description;
    }
    if (/[{}]/.test(title + description)) continue; // {use} 처럼 옷 데이터가 있어야 채워지는 글은 catalog 에서
    seo[p.key] = { title, description, index: p.index !== false, full: p.brandFirst ? site.name + site.titleSep + title : title + site.titleSep + site.name };
  }

  return {
    sample,
    site,
    home,
    nav: { clothes, guide, legal, byKey, top: [...clothes, ...guide.filter((i) => i.top)], footer: [...clothes, ...guide.filter((i) => i.footer !== false)] },
    pages: Object.fromEntries(on(nav.flow).map((i) => [i.key, i])),
    shopHost: new URL(site.shop.cafe24).host, // '구매하기' 위의 한 줄에 적는 카페24 쇼핑몰 주소
    guide: guideData,
    legal: legalData,
    apply: applyData,
    terms,
    hasMenu: clothes.length + guide.length > 0,
    bar: bar.length >= 3 ? bar : [],
    seo,
  };
}
