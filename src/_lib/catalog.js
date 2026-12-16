// 옷 데이터(src/_data/products/*.json)를 읽어 화면이 쓸 꼴로 셈한다(docs/설계/데이터틀.md 3번).
// - 옷마다: 주소, 사진의 사본 주소와 크기, 대여와 구매, 값 글자, 호수, 옷 정보, 검색용 제목과 설명, 함께 보여 줄 옷.
// - 목록 화면: 행사 페이지(돌복, 화동, 연주회와 콩쿨)와 품목 목록(드레스, 정장, 구두와 소품). 보이는 옷이 한 벌이라도 있는 것만 생긴다. 메뉴도 여기서 선다.
// - 값이 없는 칸은 지어내지 않고 비워서 돌려준다. 틀은 빈 칸을 화면에서 뺀다.
// FORMAL_SAMPLE=1 이면 sample.json 의 본보기 값을 덮어쓴다(검사용. 올라가지 않음).
// 틀이 아니라 계산만 하는 파일이라 src/_data 밖에 둔다(v.js 와 catalog.js, 검사 스크립트가 함께 쓴다).
import { readFileSync } from "node:fs";

const read = (f) => JSON.parse(readFileSync(new URL(`../_data/${f}`, import.meta.url), "utf8"));
const won = (n) => n.toLocaleString("ko-KR");
const tidy = (s) => s.replace(/\s+/g, " ").trim();
const fill = (s, map) => s.replace(/\{(\w+)\}/g, (m, k) => (k in map ? map[k] : m));
const len = (s) => [...s].length;
// 받침이 있으면 '은', 없으면 '는'
const eunNeun = (word) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? "은" : "는";
};
const mergeDeep = (a, b) => {
  const out = { ...a };
  for (const [k, val] of Object.entries(b)) out[k] = val && typeof val === "object" && !Array.isArray(val) ? mergeDeep(a[k] || {}, val) : val;
  return out;
};

// 옷 데이터를 읽는다. sample 이면 본보기 값을 덮어쓰고 본보기에만 있는 옷을 더한다.
export function loadProducts(sample) {
  const categories = read("categories.json");
  const smp = sample ? read("sample.json") : null;
  const all = [];
  for (const c of categories) {
    let list = read(`products/${c.key}.json`);
    if (smp) list = list.map((p) => (smp.products[p.id] ? mergeDeep(p, smp.products[p.id]) : p));
    for (const p of list) all.push({ ...p, category: c.key });
  }
  if (smp) {
    const kinds = read("kinds.json");
    for (const p of smp.addProducts) all.push({ ...p, category: kinds.find((k) => k.key === p.kind).category });
    for (const p of all) for (const col of p.colors) for (const ph of col.photos) if (smp.photoModels[ph.file]) ph.model = smp.photoModels[ph.file];
  }
  return { categories, products: all, sizes: smp ? smp.sizes : read("sizes.json") };
}

let memo = {};
export function buildCatalog(sample) {
  const memoKey = sample ? "s" : "r";
  if (memo[memoKey]) return memo[memoKey];
  const { categories, products: raw, sizes: sizeTable } = loadProducts(sample);
  const site = read("site.json");
  const ui = read("ui.json");
  const kinds = read("kinds.json");
  const events = read("events.json");
  const tones = read("tones.json");
  const seo = read("seo.json");
  const listText = read("lists.json");
  const photos = read("photos.json");
  const byKey = (list) => new Map(list.map((x) => [x.key, x]));
  const catBy = byKey(categories), kindBy = byKey(kinds), eventBy = byKey(events), toneBy = byKey(tones), sizeBy = byKey(sizeTable);
  const sizeOrder = sizeTable.map((s) => s.key);
  const img = (name) => `/img/products/${name}.webp`;
  const srcset = (slug, widths, mid = "") => widths.map((w) => `${img(`${slug}${mid}-${w}`)} ${w}w`).join(", ");
  const USE = { both: ui.use.both, rent: ui.use.rent, buy: ui.use.buy, none: "" };

  const shown = raw.filter((p) => p.status !== "hide");
  const listed = shown.filter((p) => p.status === "show"); // 목록과 메뉴에는 지금 보여 줄 수 있는 옷만. 'soon' 은 상세만 남는다
  const standing = new Set([...categories.filter((c) => listed.some((p) => p.category === c.key)).map((c) => c.key), ...events.filter((e) => e.page && listed.some((p) => p.events.includes(e.key))).map((e) => e.key)]);

  const view = new Map();
  for (const p of shown) {
    const cat = catBy.get(p.category);
    const kind = kindBy.get(p.kind);
    const rentOn = p.rent.on === true, buyOn = p.buy.on === true;
    const useKey = rentOn && buyOn ? "both" : rentOn ? "rent" : buyOn ? "buy" : "none";
    const manyColors = p.colors.length > 1;

    // 사진: 전신 컷을 맨 앞에 두지 않고 데이터에 적힌 차례 그대로. 카드에는 전신 컷을 먼저 고른다.
    const shots = p.colors.flatMap((col) => col.photos.map((ph) => {
      const m = photos.files[ph.file];
      if (!m) throw new Error(`${p.id}: 사진 사본이 없음(${ph.file}). npm run images 를 먼저 돌리세요.`);
      const big = m.widths[m.widths.length - 1];
      const mid = m.widths.filter((w) => w <= 960).pop();
      const cut = seo.product.cut[ph.cut];
      const size = ph.model && ph.model.size && sizeBy.get(ph.model.size);
      return {
        cut: ph.cut, tone: col.tone, w: m.w, h: m.h,
        src: img(`${m.slug}-${mid}`), srcset: srcset(m.slug, m.widths), thumb: img(`${m.slug}-${m.widths[0]}`),
        zoom: ph.small ? null : img(`${m.slug}-${big}`),
        alt: fill(manyColors ? ui.product.photoAltColor : ui.product.photoAlt, { name: p.name, color: col.name, cut }),
        model: ph.model && ph.model.height ? fill(size ? ui.product.model : ui.product.modelHeight, { height: ph.model.height, size: size ? size.name : "" }) : null,
      };
    }));
    const firstIdx = Math.max(0, p.colors.flatMap((c) => c.photos).findIndex((ph) => ph.cut === "full"));
    const first = shots[firstIdx];
    const cardCrop = photos.cards[p.id];
    const card = !first ? null : cardCrop
      ? { src: img(`${cardCrop.slug}-card-${p.id}-${cardCrop.widths[0]}`), srcset: srcset(cardCrop.slug, cardCrop.widths, `-card-${p.id}`), w: cardCrop.w, h: cardCrop.h }
      : { src: first.thumb, srcset: first.srcset.split(", ").filter((s) => parseInt(s.split(" ")[1]) <= 960).join(", "), w: first.w, h: first.h };

    // 호수: sizes.json 의 차례대로. 대여도 구매도 안 되는 호수는 '지금 없어요'
    const sizes = [...p.sizes].sort((a, b) => sizeOrder.indexOf(a.size) - sizeOrder.indexOf(b.size)).map((s) => {
      const t = sizeBy.get(s.size);
      const rent = rentOn && s.rent, buy = buyOn && s.buy;
      const state = !rent && !buy ? "none" : rentOn && buyOn && !rent ? "buyOnly" : rentOn && buyOn && !buy ? "rentOnly" : "ok";
      return {
        key: s.size, name: t.name, rent, buy, state,
        sub: state === "none" ? ui.product.sizeNoneShort : state === "buyOnly" ? ui.product.sizeBuyOnlyShort : state === "rentOnly" ? ui.product.sizeRentOnlyShort : [t.age, t.height, t.weight].filter(Boolean).join(", "),
        note: state === "none" ? ui.product.sizeNone : state === "buyOnly" ? ui.product.sizeBuyOnly : state === "rentOnly" ? ui.product.sizeRentOnly : fill(ui.product.sizePicked, { name: t.name }),
        measures: Object.entries(s.measures || {}).map(([k, val]) => `${k} ${val}cm`).join(", "),
      };
    });
    const live = sizes.filter((s) => s.state !== "none");
    const sizeRange = live.length > 1 ? fill(ui.card.sizeRange, { min: live[0].name, max: live[live.length - 1].name }) : live.length === 1 ? live[0].name : null;

    // 값: 비어 있으면 글자를 만들지 않는다. 호수마다 대여 값이 다를 때만 '부터'
    const rentPrices = rentOn ? [p.rent.price, ...p.sizes.filter((s) => s.rent && s.rentPrice).map((s) => s.rentPrice)].filter(Boolean) : [];
    const rentMin = rentPrices.length ? Math.min(...rentPrices) : null;
    const rentFrom = new Set(rentPrices).size > 1;
    const buyPrice = buyOn && p.buy.price ? p.buy.price : null;
    // '구매하기'가 가는 곳: 코디업 카페24 쇼핑몰의 그 상품 화면(결제구조.md 6번의 가). 상품 번호가 없으면 단추가 서지 않는다
    const buyUrl = buyOn && Number.isInteger(p.buy.cafe24No) && p.buy.cafe24No > 0 ? `${site.shop.cafe24}/product/detail.html?product_no=${p.buy.cafe24No}` : null;
    // 옷값: 변상과 연체의 위쪽 한도(대여 약관). 대여하는 옷에만 보인다. 따로 적지 않았고 파는 옷이면 구매 값을 쓴다(약관: 파는 옷은 판매 값과 같다)
    const clothValue = rentOn ? p.rent.value || buyPrice : null;
    const price = {
      value: clothValue ? fill(ui.product.value, { price: won(clothValue) }) : null,
      rent: rentMin ? fill(rentFrom ? ui.product.priceFrom : ui.product.priceUnit, { price: won(rentMin) }) : null,
      buy: buyPrice ? fill(ui.product.priceUnit, { price: won(buyPrice) }) : null,
      cardRent: rentMin ? fill(rentFrom ? ui.card.rentPriceFrom : ui.card.rentPrice, { price: won(rentMin) }) : null,
      cardBuy: buyPrice ? fill(ui.card.buyPrice, { price: won(buyPrice) }) : null,
    };

    // '국내 제작' 딱지는 직접 제작이고 제조국이 대한민국인 옷에만 저절로 붙는다(손으로 적지 않음)
    const made = p.source === "made" && p.info.madeIn === "대한민국";
    const partsOk = p.parts.length > 0 && !p.draft.includes("parts"); // 대표가 확인한 뒤에만 보인다
    const kcName = (k) => (k && k.grade ? [ui.kc[k.grade], k.no].filter(Boolean).join(" ") : null);
    const kcLines = [kcName(p.kc), ...p.sizes.filter((s) => s.kc && s.kc.grade).map((s) => `${sizeBy.get(s.size).name}: ${kcName(s.kc)}`)].filter(Boolean);
    const info = [
      ["material", p.info.material],
      ["measures", sizes.filter((s) => s.measures).map((s) => `${s.name}: ${s.measures}`)],
      ["age", p.info.age],
      ["maker", p.info.maker],
      ["importer", p.info.importer],
      ["madeIn", p.info.madeIn],
      ["madeYm", p.info.madeYm],
      ["care", p.info.care],
      ["kc", kcLines],
      ["warnings", p.info.warnings],
    ].map(([key, val]) => ({ key, lines: [].concat(val || []).filter(Boolean) })).filter((r) => r.lines.length);
    const colorNames = p.colors.map((c) => c.name).join(", ");
    const spec = info.length ? [{ key: "color", lines: [colorNames] }, ...info] : [];

    // 검색 결과와 주소를 보냈을 때 뜨는 제목, 설명(검색준비.md 2-3)
    const title = tidy(fill(seo.product.title, { name: p.name, use: USE[useKey] }));
    const whoKind = tidy(`${ui.who[p.who] || ""} ${kind.name}`);
    const description = tidy(fill(seo.product.description, { whoKind, summary: p.summary || "", useSentence: seo.product.useSentence[useKey] }));
    const url = `/p/${p.id}/`;
    const evs = p.events.map((k) => eventBy.get(k)).map((e) => ({ key: e.key, name: e.name, url: e.page && standing.has(e.key) ? e.page : null }));

    const ld = [{
      "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: site.name, item: site.url + "/" },
        ...(standing.has(cat.key) ? [{ "@type": "ListItem", position: 2, name: cat.name, item: site.url + cat.url }] : []),
        { "@type": "ListItem", position: standing.has(cat.key) ? 3 : 2, name: p.name },
      ],
    }];
    // 옷 꼬리표는 구매가 되고 구매 값이 있는 옷만(검색준비.md 6-1). 대여 값은 넣지 않는다(정할 것 65)
    if (buyPrice && p.status === "show") {
      ld.push({
        "@context": "https://schema.org", "@type": "Product", name: p.name,
        ...(p.summary ? { description: p.summary } : {}),
        image: shots.map((s) => site.url + s.src),
        color: colorNames,
        ...(p.who === "girl" || p.who === "boy" ? { audience: { "@type": "PeopleAudience", suggestedGender: p.who === "girl" ? "female" : "male" } } : {}),
        offers: { "@type": "Offer", url: site.url + url, price: String(buyPrice), priceCurrency: "KRW", availability: "https://schema.org/InStock" },
      });
    }

    view.set(p.id, {
      id: p.id, name: p.name, url, status: p.status, soon: p.status === "soon", addedOn: p.addedOn,
      category: { key: cat.key, name: cat.name, url: standing.has(cat.key) ? cat.url : null },
      kind: { key: kind.key, name: kind.name }, who: p.who,
      summary: p.summary, colorNames, colorCode: p.colors[0] ? p.colors[0].code : null,
      colors: p.colors.map((c) => ({ code: c.code, name: c.name })), notice: kind.notice, // 신청서가 읽는 값(src/_lib/apply.js)
      events: evs, shots, card,
      rentOn, buyOn, useKey, uses: [rentOn && "rent", buyOn && "buy"].filter(Boolean),
      rentNote: p.rent.on === false ? p.rent.note : null, buyNote: p.buy.on === false ? p.buy.note : null,
      rentExtra: p.rent.on ? p.rent.note : null, buyExtra: p.buy.on ? p.buy.note : null,
      price, buyUrl, sizes, sizeRange, made,
      // 들어 있는 것: 옷의 구성(대표가 확인한 것만)과 대여 값에 함께 들어 있는 것
      parts: [partsOk ? p.parts : [], rentOn ? p.rent.includes : []].flat().join(", ") || null,
      notIncluded: partsOk && p.notIncluded.length ? fill(ui.product.partsOutBody, { things: p.notIncluded.join(", ") + eunNeun(p.notIncluded[p.notIncluded.length - 1]) }) : null,
      spec,
      goesWith: p.goesWith,
      seo: { title, description, index: true, full: title + site.titleSep + site.name },
      og: photos.og[p.id] ? { src: `/img/products/og/${p.id}.jpg`, width: site.ogImage.product.width, height: site.ogImage.product.height } : null,
      ld,
      // 걸러 보기가 읽는 값(목록 카드의 data-* 로 나간다)
      attrs: {
        who: p.who === "both" ? "boy girl" : p.who,
        use: [rentOn && "rent", buyOn && "buy"].filter(Boolean).join(" "),
        size: live.map((s) => s.key).join(" "),
        color: [...new Set(p.colors.map((c) => c.tone))].join(" "),
        event: p.events.join(" "),
        kind: p.kind,
      },
    });
  }
  // 함께 보여 줄 옷: 보이는 옷만, 까닭(맞춰 입는 옷, 구두, 소품)마다 묶음으로
  for (const v of view.values()) {
    const groups = [];
    for (const why of ["match", "shoes", "acc"]) {
      // 카드에 쓸 값만 옮겨 담는다(옷끼리 서로를 가리키면 데이터가 돌고 돌아 빌드가 멈출 수 있다)
      const items = v.goesWith.filter((g) => g.why === why).map((g) => view.get(g.id)).filter((x) => x && x.status === "show").map((x) => ({ id: x.id, name: x.name, url: x.url, card: x.card, uses: x.uses, colorNames: x.colorNames, sizeRange: x.sizeRange, price: x.price, attrs: x.attrs }));
      if (items.length) groups.push({ why, title: ui.why[why], items });
    }
    v.goes = groups;
  }

  // 걸러 보기 묶음에 나올 값(그 화면의 옷에 있는 값만, 이름표의 차례대로)
  const optionsOf = (group, items) => {
    const has = (v) => items.some((p) => p.attrs[group].split(" ").includes(v));
    const pick = (list, name) => list.filter((x) => has(x.key)).map((x) => ({ v: x.key, name: name(x) }));
    if (group === "who") return pick([{ key: "boy" }, { key: "girl" }], (x) => ui.who[x.key]);
    if (group === "use") return pick([{ key: "rent" }, { key: "buy" }], (x) => ui.list.useOptions[x.key]);
    if (group === "size") return pick(sizeTable, (x) => x.name);
    if (group === "color") return pick(tones, (x) => x.name);
    if (group === "event") return pick(events, (x) => x.name);
    if (group === "kind") return pick(kinds, (x) => x.name);
    return [];
  };

  const pageSeo = byKey(seo.pages);
  const makeList = (key, type, name, url, items) => {
    const text = listText[key];
    const s = pageSeo.get(key);
    const hasRent = items.some((p) => p.rentOn), hasBuy = items.some((p) => p.buyOn);
    const use = USE[hasRent && hasBuy ? "both" : hasRent ? "rent" : hasBuy ? "buy" : "none"];
    const title = tidy(s.title.replace("{use}", use));
    const ids = new Set(items.map((p) => p.id));
    const matched = items.some((p) => p.goesWith.some((g) => g.why === "match" && ids.has(g.id)));
    const intro = [text.intro, text.introExtra && text.introExtra.when === "match" && matched ? text.introExtra.text : null].filter(Boolean).join(" ");
    const description = s.descriptionAlt && !sizeTable.length ? s.descriptionAlt[0].description : s.description;
    const filters = text.filters.map((g) => ({ key: g, label: ui.list.groups[g], options: optionsOf(g, items) })).filter((f) => f.options.length > 1);
    return {
      key, type, name, url, h1: title, intro, items, filters, hasRent, hasBuy,
      tile: items[0].card,
      seo: { title, description, index: s.index !== false, full: title + site.titleSep + site.name },
      ld: [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: site.name, item: site.url + "/" }, { "@type": "ListItem", position: 2, name }] }],
    };
  };
  const cards = [...view.values()].filter((p) => p.status === "show");
  const eventLists = events.filter((e) => standing.has(e.key)).map((e) => makeList(e.key, "event", e.menu, e.page, cards.filter((p) => p.attrs.event.split(" ").includes(e.key))));
  const categoryLists = categories.filter((c) => standing.has(c.key)).map((c) => makeList(c.key, "category", c.name, c.url, cards.filter((p) => p.category.key === c.key)));
  // 큰 단추의 사진이 서로 겹치지 않게: 앞에서 쓴 옷은 건너뛰고 다음 옷의 사진을 쓴다
  const usedTile = new Set();
  for (const l of [...categoryLists, ...eventLists]) {
    const pickOne = l.items.find((p) => !usedTile.has(p.id)) || l.items[0];
    usedTile.add(pickOne.id);
    l.tile = pickOne.card;
  }

  // 홈의 '새로 들어온 옷': 올린 날이 늦은 차례. 날짜가 없는 옷은 품목을 번갈아 앞에서부터
  const dated = cards.filter((p) => p.addedOn).sort((a, b) => (a.addedOn < b.addedOn ? 1 : -1));
  const rest = [];
  const queues = categories.map((c) => cards.filter((p) => !p.addedOn && p.category.key === c.key));
  while (queues.some((q) => q.length)) for (const q of queues) if (q.length) rest.push(q.shift());
  const newest = [...dated, ...rest];

  // 검색 준비에서 정한 눈대중(제목 34자, 설명 30 ~ 90자)을 넘으면 빌드를 멈춘다
  for (const x of [...view.values(), ...eventLists, ...categoryLists]) {
    if (len(x.seo.full) > seo.limits.titleFull) throw new Error(`${x.url}: 제목이 ${len(x.seo.full)}자(${seo.limits.titleFull}자까지)`);
    if (len(x.seo.description) < seo.limits.descMin || len(x.seo.description) > seo.limits.descMax) throw new Error(`${x.url}: 설명이 ${len(x.seo.description)}자`);
  }

  memo[memoKey] = { products: [...view.values()], byId: Object.fromEntries(view), lists: [...eventLists, ...categoryLists], eventLists, categoryLists, standing: [...standing], newest };
  return memo[memoKey];
}
