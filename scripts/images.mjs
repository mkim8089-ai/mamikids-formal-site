// 옷 사진의 줄인 사본을 만든다(docs/설계/전체설계.md 3-3). 쓰는 법: npm run images   (만든 뒤 사진을 눈으로 한 번 본다)
// - 원본(자료/상품사진/)은 읽기만 한다. 하는 일은 크기 줄이기와 자르기뿐이다. 아이의 얼굴이나 몸은 고치지 않는다.
// - 옷 데이터(src/_data/products/*.json)에 적힌 사진마다 src/img/products/ 에 가로 480, 960, 1600 의 webp 를 만든다.
//   원본보다 크게는 만들지 않는다(작은 사본뿐인 13장은 960 이나 800 까지).
// - 사진에 card(자를 자리. 원본의 픽셀)가 적혀 있으면 목록 카드에 쓸 자른 사본을 따로 만든다(두 아이가 함께 찍힌 사진. 정할 것 70).
// - 옷마다 주소를 보냈을 때 뜨는 그림(800x400 JPG. 세로 사진을 흰 바탕 가운데에 통째로)을 og/ 에 만든다.
// - 무엇을 만들었는지는 src/_data/photos.json 에 적는다. 틀은 이 파일로 크기와 주소를 안다. 검사(check-products)가 원본이 바뀌었는지를 이 파일로 본다.
// 본보기 값(sample.json)에만 있는 옷의 사진도 함께 만든다(검사용 빌드가 쓴다).
import sharp from "sharp";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join, basename } from "node:path";

const SRC = "자료/상품사진";
const OUT = "src/img/products";
const WIDTHS = [480, 960, 1600];
const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const site = read("src/_data/site.json");
const sample = read("src/_data/sample.json");

const slugOf = (file) => basename(file).split("_")[0].toLowerCase();
const sha1 = (file) => createHash("sha1").update(readFileSync(file)).digest("hex").slice(0, 16);

const products = ["dress", "suit", "shoes"].flatMap((c) => read(`src/_data/products/${c}.json`));
for (const p of sample.addProducts || []) products.push(p);

mkdirSync(join(OUT, "og"), { recursive: true });
const manifest = { _note: "npm run images 가 만드는 파일. 손으로 고치지 않는다. 옷 사진의 줄인 사본이 어떤 크기로 있는지 적혀 있다.", files: {}, cards: {}, og: {} };
const made = new Set();
const slugs = new Map();

async function webp(pipe, out, quality) {
  await pipe.webp({ quality, effort: 6 }).toFile(out);
  made.add(basename(out));
}

for (const p of products) {
  const photos = p.colors.flatMap((c) => c.photos);
  for (const ph of photos) {
    const file = join(SRC, ph.file);
    if (!existsSync(file)) throw new Error(`${p.id}: 사진 파일이 없음 ${ph.file}`);
    const slug = slugOf(ph.file);
    if (slugs.has(slug) && slugs.get(slug) !== ph.file) throw new Error(`사진 이름의 앞머리가 겹침: ${ph.file} 와 ${slugs.get(slug)}`);
    slugs.set(slug, ph.file);
    const meta = await sharp(file).metadata();
    if (!manifest.files[ph.file]) {
      const widths = [...new Set(WIDTHS.map((w) => Math.min(w, meta.width)))].filter((w, i, a) => i === 0 || w > a[i - 1] * 1.15);
      for (const w of widths) await webp(sharp(file).rotate().resize({ width: w }), join(OUT, `${slug}-${w}.webp`), w > 1000 ? 72 : 78);
      manifest.files[ph.file] = { slug, w: meta.width, h: meta.height, widths, sha1: sha1(file) };
    }
    if (ph.card) {
      const { x, y, w, h } = ph.card;
      if (x + w > meta.width || y + h > meta.height) throw new Error(`${p.id}: 자를 자리가 사진 밖으로 나감`);
      const widths = [Math.min(480, w)];
      for (const cw of widths) await webp(sharp(file).rotate().extract({ left: x, top: y, width: w, height: h }).resize({ width: cw }), join(OUT, `${slug}-card-${p.id}-${cw}.webp`), 80);
      manifest.cards[p.id] = { slug, w, h, widths };
    }
  }
  // 주소를 보냈을 때 뜨는 그림: 첫 사진(전신 컷이 있으면 그것)을 통째로
  const first = photos.find((ph) => ph.cut === "full") || photos[0];
  if (first) {
    const { width, height } = site.ogImage.product;
    await sharp(join(SRC, first.file)).rotate().resize({ width, height, fit: "contain", background: "#FFFFFF" }).flatten({ background: "#FFFFFF" }).jpeg({ quality: 84, mozjpeg: true }).toFile(join(OUT, "og", `${p.id}.jpg`));
    made.add(`og/${p.id}.jpg`);
    manifest.og[p.id] = true;
  }
}

// 데이터에서 빠진 사진의 옛 사본은 지운다
for (const f of readdirSync(OUT)) if (f.endsWith(".webp") && !made.has(f)) rmSync(join(OUT, f));
for (const f of readdirSync(join(OUT, "og"))) if (!made.has(`og/${f}`)) rmSync(join(OUT, "og", f));

writeFileSync("src/_data/photos.json", JSON.stringify(manifest, null, 1) + "\n");
console.log(`원본 ${Object.keys(manifest.files).length}장 → 사본 ${made.size}개 (${OUT}). 만든 사진을 눈으로 한 번 보세요.`);
