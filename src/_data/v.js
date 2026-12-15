// 틀이 읽는 값 한 묶음(v.site, v.nav, v.menu, v.bar, v.seo).
// site.json 과 nav.json 을 읽어 '지금 화면에 나올 것'을 셈한다. 값이 없는 칸, 아직 만들지 않은 페이지의 메뉴는 여기서 빠진다.
// FORMAL_SAMPLE=1 이면 sample.json 의 본보기 값을 덮어쓴다(검사용. 올라가지 않음).
import { readFileSync } from "node:fs";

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
  if (sample) {
    site = merge(site, smp.site);
    for (const group of [nav.clothes, nav.guide, nav.legal]) for (const item of group) item.ready = true;
    home.worries.items.forEach((w, i) => (w.value = smp.worryValues[i]));
  }
  // 공정거래위원회의 사업자정보 확인 화면(사업자등록번호가 있을 때만)
  site.company.bizCheckUrl = site.company.bizNo ? `https://www.ftc.go.kr/bizCommPop.do?wrkr_no=${site.company.bizNo.replace(/\D/g, "")}` : null;
  const on = (list) => list.filter((i) => i.ready);
  const clothes = on(nav.clothes);
  const guide = on(nav.guide);
  const legal = on(nav.legal);
  const byKey = Object.fromEntries([...clothes, ...guide, ...legal].map((i) => [i.key, i]));

  // 휴대폰 아래 띠: 전화, 카카오톡, 대여 안내, 매장 피팅 예약 가운데 있는 것만. 한두 칸만 남으면 띠를 숨긴다(문구초안 2-6).
  const bar = [];
  if (site.contact.phone) bar.push({ kind: "phone", href: `tel:${site.contact.phone}` });
  if (site.contact.kakaoUrl) bar.push({ kind: "kakao", href: site.contact.kakaoUrl, out: true });
  for (const g of guide.filter((i) => i.bar)) bar.push({ name: g.name, href: g.url });

  // 검색 결과에 뜨는 제목과 설명. 글은 docs/설계/데이터초안/seo.json(B8 초안)에서 읽는다. D2 에서 이 파일을 src/_data/ 로 옮긴다.
  const seoDraft = read("../../docs/설계/데이터초안/seo.json");
  const seo = {};
  for (const p of seoDraft.pages) {
    let title = p.title;
    let description = p.description;
    if (p.key === "home") {
      // titleAlt[0]: 돌복 메뉴가 서지 않았을 때 / descriptionAlt[0]: 행사 메뉴가 하나도 서지 않았을 때
      if (!byKey.dol) title = p.titleAlt[0].title;
      if (!byKey.dol && !byKey.hwadong && !byKey.concert) description = p.descriptionAlt[0].description;
    }
    if (/[{}]/.test(title + description)) continue; // {use} 처럼 옷 데이터가 있어야 채워지는 글은 D2 에서
    seo[p.key] = { title, description, index: p.index !== false, full: p.brandFirst ? site.name + site.titleSep + title : title + site.titleSep + site.name };
  }

  return {
    sample,
    site,
    home,
    nav: { clothes, guide, legal, byKey, top: [...clothes, ...guide.filter((i) => i.top)], footer: [...clothes, ...guide.filter((i) => i.footer !== false)] },
    hasMenu: clothes.length + guide.length > 0,
    bar: bar.length >= 3 ? bar : [],
    seo,
  };
}
