// 사이트 공통 그림을 만든다: 주소를 보냈을 때 뜨는 그림(src/img/og/default.jpg, 1200x630)과 작은 아이콘(favicon.ico, src/img/icons/).
// 로고 파일이 아직 없어서 글자 로고로만 만든다(매장 시안에서 자른 로고 그림은 쓰지 않는다. CLAUDE.md).
// 공통 그림에 모델 사진을 넣지 않은 까닭: 사진을 써도 되는 범위(정할 것 13)의 답이 아직 없다. 답과 로고 파일이 오면 다시 만든다(정할 것 67).
// 쓰는 법: node scripts/make-brand-images.mjs   (만든 뒤 그림을 눈으로 한 번 본다)
import { chromium } from "playwright";
import sharp from "sharp";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const site = JSON.parse(readFileSync("src/_data/site.json", "utf8"));
const font = readFileSync("src/fonts/logo/logo-700.woff2").toString("base64");
const css = `@font-face{font-family:L;src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:700}
*{margin:0;box-sizing:border-box}body{background:#fff;color:#3B2416;font-family:L,Georgia,serif;font-weight:700}`;

const og = `<style>${css}
.f{width:1200px;height:630px;padding:28px;background:#fff}
.in{height:100%;border:2px solid #D9A21B;display:flex;flex-direction:column;align-items:center;justify-content:center}
b{font-size:150px;line-height:1;letter-spacing:-.01em}
.s{display:flex;align-items:center;gap:28px;width:640px;margin-top:30px;font-family:system-ui,sans-serif;font-size:44px;letter-spacing:.42em;text-indent:.42em;font-weight:600}
.s::before,.s::after{content:"";flex:1;height:2px;background:#D9A21B}</style>
<div class="f"><div class="in"><b>${site.logo.word}</b><div class="s">${site.logo.sub}</div></div></div>`;
const icon = (px) => `<style>${css}
.i{width:${px}px;height:${px}px;background:#3B2416;color:#fff;display:flex;align-items:center;justify-content:center;font-size:${px * 0.74}px;line-height:1;padding-bottom:${px * 0.1}px;border-bottom:${Math.max(2, Math.round(px * 0.06))}px solid #D9A21B}</style>
<div class="i">m</div>`;

const browser = await chromium.launch();
const shot = async (html, width, height) => {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  const buf = await page.screenshot({ type: "png" });
  await page.close();
  return buf;
};
mkdirSync("src/img/og", { recursive: true });
mkdirSync("src/img/icons", { recursive: true });
await sharp(await shot(og, 1200, 630)).jpeg({ quality: 88, mozjpeg: true }).toFile("src/img/og/default.jpg");
for (const [name, px] of [["apple-touch-icon", 180], ["icon-192", 192], ["icon-512", 512]]) {
  await sharp(await shot(icon(px), px, px)).png({ compressionLevel: 9 }).toFile(`src/img/icons/${name}.png`);
}
// favicon.ico: 48x48 PNG 한 장을 ICO 틀에 담는다
const png = await sharp(await shot(icon(48), 48, 48)).png({ compressionLevel: 9 }).toBuffer();
const head = Buffer.alloc(22);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
head.writeUInt8(48, 6); head.writeUInt8(48, 7); head.writeUInt8(0, 8); head.writeUInt8(0, 9);
head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
writeFileSync("src/favicon.ico", Buffer.concat([head, png]));
await browser.close();
console.log("만듦: src/img/og/default.jpg, src/img/icons/*.png, src/favicon.ico");
