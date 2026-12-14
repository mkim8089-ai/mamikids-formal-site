#!/usr/bin/env python3
"""글자 로고 두 버전(가: 세리프, 나: 간판 같은 고딕)을 한 장에 나란히 찍는다. (할 일 C4c, 2026-12-15)

홈 시안의 머리와 맨 아래 갈색 칸을 휴대폰(390)과 컴퓨터(1440) 폭에서 가, 나로 찍어
docs/시안/화면/로고비교_가나.jpg 한 장으로 붙인다. 맨 위에는 크게 키운 로고와 진짜 간판 사진의 글자를 함께 둔다.

쓰는 법:  python3 docs/시안/도구/make-logo-compare.py <Pretendard-Bold.otf 가 있는 폴더>
필요한 것:  pip install playwright pillow
"""
import io, os, sys
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright

here = os.path.dirname(os.path.abspath(__file__))
mock = os.path.dirname(here)
repo = os.path.dirname(os.path.dirname(mock))
src = sys.argv[1]
K = 2  # 그림은 두 배로 찍는다
BROWN, SOFT, HAIR = "#3B2416", "#6A5142", "#E6E2DD"

def font(size, bold=True):
    return ImageFont.truetype(os.path.join(src, "Pretendard-Bold.otf" if bold else "Pretendard-Regular.otf"), size * K)

shots = {}
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (390, 1440):
        page = b.new_page(viewport={"width": width, "height": 900}, device_scale_factor=K)
        page.goto("file://" + os.path.join(mock, "홈.html"))
        page.add_style_tag(content=".mock,.bar{display:none !important}")
        for logo in ("a", "b"):
            page.evaluate("v => { document.body.dataset.logo = v; }", logo)
            page.evaluate("() => document.fonts.ready")
            page.wait_for_timeout(200)
            shots[(width, logo, "머리")] = Image.open(io.BytesIO(page.locator(".head").screenshot()))
            foot = page.locator(".foot").bounding_box()
            cut = page.locator(".foot-menu").bounding_box()
            h = cut["y"] + cut["height"] - foot["y"] + 8
            page.locator(".foot").scroll_into_view_if_needed()
            shots[(width, logo, "아래")] = Image.open(io.BytesIO(page.screenshot(full_page=True, clip={"x": 0, "y": foot["y"], "width": width, "height": h})))
        page.close()
    # 크게 키운 로고: 흰 바탕과 갈색 바탕
    page = b.new_page(viewport={"width": 390, "height": 900}, device_scale_factor=K * 3)
    page.goto("file://" + os.path.join(mock, "홈.html"))
    page.add_style_tag(content=".mock,.bar{display:none !important}")
    for logo in ("a", "b"):
        page.evaluate("v => { document.body.dataset.logo = v; }", logo)
        page.evaluate("() => document.fonts.ready")
        page.wait_for_timeout(200)
        for where, sel in (("흰", ".head .logo"), ("갈", ".foot .logo")):
            page.locator(sel).scroll_into_view_if_needed()
            box = page.locator(sel).bounding_box()  # 지금 보이는 화면 기준의 자리
            pad = 14
            shots[("큰", logo, where)] = Image.open(io.BytesIO(page.screenshot(clip={"x": box["x"] - pad, "y": box["y"] - pad, "width": box["width"] + pad * 2, "height": box["height"] + pad * 2})))
    b.close()

# 진짜 간판 사진에서 글자 부분만 (견주어 보려고. 사이트에는 쓰지 않음)
sign = Image.open(os.path.join(repo, "자료", "매장", "실제매장_길쪽_간판과어닝.jpg")).convert("RGB")
sign_a = sign.crop((270, 385, 480, 458))   # 크림색 간판의 글자
sign_b = sign.crop((335, 555, 535, 618))   # 갈색 어닝의 글자

W = 1560 * K
M = 40 * K
rows = []  # (그리는 함수, 높이)

def text_row(t, size, bold=True, color=BROWN, gap=10):
    f = font(size, bold)
    def draw(im, d, y): d.text((M, y), t, font=f, fill=color)
    rows.append((draw, (size + gap) * K + size * K // 3))

def images_row(items, gap=24):
    """items: (작은 제목, 그림). 왼쪽부터 나란히."""
    f = font(15)
    hmax = max(im.height for _, im in items)
    def draw(im, d, y):
        x = M
        for cap, pic in items:
            d.text((x, y), cap, font=f, fill=SOFT)
            im.paste(pic, (x, y + 26 * K))
            d.rectangle((x - 1, y + 26 * K - 1, x + pic.width, y + 26 * K + pic.height), outline=HAIR)
            x += pic.width + gap * K
    rows.append((draw, hmax + 26 * K + 22 * K))

def fit(pic, h):
    return pic.resize((round(pic.width * h / pic.height), h), Image.LANCZOS)

text_row("글자 로고 두 버전 (홈 시안, 2026-12-15)", 26)
text_row("가: 지금 시안의 세리프   /   나: 진짜 간판 같은 굵은 고딕   (방패 마크는 로고 파일이 오면 넣음)", 16, bold=False, color=SOFT)
text_row("1. 크게 본 모습", 20, gap=16)
bh = 96 * K
images_row([("가 (흰 바탕)", fit(shots[("큰", "a", "흰")], bh)), ("나 (흰 바탕)", fit(shots[("큰", "b", "흰")], bh)),
            ("가 (갈색 바탕)", fit(shots[("큰", "a", "갈")], bh)), ("나 (갈색 바탕)", fit(shots[("큰", "b", "갈")], bh)),
            ("진짜 간판", fit(sign_a, bh)), ("진짜 어닝", fit(sign_b, bh))])
text_row("2. 휴대폰 (폭 390)", 20, gap=16)
images_row([("가: 머리", shots[(390, "a", "머리")]), ("나: 머리", shots[(390, "b", "머리")])])
images_row([("가: 맨 아래", shots[(390, "a", "아래")]), ("나: 맨 아래", shots[(390, "b", "아래")])])
text_row("3. 컴퓨터 (폭 1440)", 20, gap=16)
for logo, nm in (("a", "가"), ("b", "나")):
    images_row([(nm + ": 머리", shots[(1440, logo, "머리")])])
for logo, nm in (("a", "가"), ("b", "나")):
    images_row([(nm + ": 맨 아래", shots[(1440, logo, "아래")])])

H = M + sum(h for _, h in rows) + M // 2
sheet = Image.new("RGB", (W, H), "#FFFFFF")
d = ImageDraw.Draw(sheet)
y = M
for draw, h in rows:
    draw(sheet, d, y); y += h
out = os.path.join(mock, "화면", "로고비교_가나.jpg")
sheet.save(out, quality=84)
print(out, sheet.size, os.path.getsize(out) // 1024, "KB")
