// 마미키즈 포멀 홈페이지 빌드 설정 (Eleventy). 짜임은 docs/설계/전체설계.md 4번.
// - 내용은 src/_data/ 의 데이터 파일에만 둔다. 틀(src/_includes, src/*.njk)에는 글을 직접 쓰지 않는다.
// - 화면에 [자리표시자]나 {채우지 않은 자리}, 가운뎃점이 남으면 빌드를 멈춘다.
// - FORMAL_SAMPLE=1 이면 검사용 본보기 값으로 _site_sample 에 만든다(올라가지 않음. src/_data/v.js).

const FONT_DIR = "node_modules/pretendard/dist/web/variable";
const MIDDLE_DOTS = /[·・‧ㆍ•･∙]/;
const PLACEHOLDER = /\[[^\]\n<>]{1,60}\]|\{[^}\n<>]{1,60}\}/;

function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");
}

export default function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ "src/css": "css" });
  eleventyConfig.addPassthroughCopy({ "src/js": "js" });
  eleventyConfig.addPassthroughCopy({ "src/img": "img" });
  eleventyConfig.addPassthroughCopy({ "src/fonts": "fonts" });
  eleventyConfig.addPassthroughCopy({ "src/favicon.ico": "favicon.ico" });
  // 본문 글꼴(Pretendard)은 저장소에 넣지 않고 설치된 패키지에서 복사한다(화면에 나온 글자의 조각만 받는 방식). 바깥 글꼴 서버를 쓰지 않는다.
  eleventyConfig.addPassthroughCopy({
    [`${FONT_DIR}/pretendardvariable-dynamic-subset.css`]: "fonts/pretendard/pretendard.css",
    [`${FONT_DIR}/woff2-dynamic-subset`]: "fonts/pretendard/woff2-dynamic-subset",
  });

  // 스크립트가 읽을 값을 페이지에 넣을 때 씀. '<' 를 바꿔서 글자 속의 태그가 페이지를 깨지 않게 한다.
  eleventyConfig.addFilter("json", (value) => JSON.stringify(value).replace(/</g, "\\u003c"));

  // 글 규칙: 자리표시자나 가운뎃점이 화면 글자나 대체 글에 남으면 빌드를 멈춘다.
  eleventyConfig.addTransform("copy-rules", function (content) {
    const out = this.page.outputPath;
    if (!out || !out.endsWith(".html")) return content;
    const text = visibleText(content);
    const attrs = (content.match(/\b(?:alt|title|aria-label|content|placeholder)="[^"]*"/g) || []).join(" ");
    const bad = [];
    const ph = text.match(PLACEHOLDER) || attrs.match(PLACEHOLDER);
    if (ph) bad.push(`채우지 않은 자리 ${ph[0]}`);
    if (MIDDLE_DOTS.test(text) || MIDDLE_DOTS.test(attrs)) bad.push("가운뎃점");
    if (bad.length) throw new Error(`글 규칙 위반 (${out}): ${bad.join(", ")}`);
    return content;
  });

  return {
    dir: { input: "src", output: process.env.FORMAL_SAMPLE === "1" ? "_site_sample" : "_site", includes: "_includes", data: "_data" },
    templateFormats: ["njk"],
    htmlTemplateEngine: "njk",
  };
}
