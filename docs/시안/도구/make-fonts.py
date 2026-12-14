#!/usr/bin/env python3
"""시안에 쓰는 글꼴 파일을 만든다.

docs/시안/*.html 에 나오는 글자만 골라 작은 woff2 로 줄인다(한글 글꼴은 통째로 넣으면 한 벌에 3~20MB).
시안의 글을 고쳐 새 글자가 생기면 다시 돌린다. 안 돌리면 그 글자만 다른 글꼴로 보인다.

쓰는 법:  python3 docs/시안/도구/make-fonts.py <원본 글꼴을 받아 둔 폴더>
필요한 것:  pip install fonttools brotli
원본(모두 SIL Open Font License 1.1):
  NotoSerifKR[wght].ttf ← github.com/google/fonts 의 ofl/notoserifkr
  Pretendard-Regular.otf, Pretendard-SemiBold.otf, Pretendard-Bold.otf ← github.com/orioncactus/pretendard
  Montserrat[wght].ttf ← github.com/google/fonts 의 ofl/montserrat (로고 견주기의 '나'에만 씀. 없으면 건너뜀)
"""
import glob, os, sys
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

src = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
mock = os.path.dirname(here)
out = os.path.join(mock, "fonts")
os.makedirs(out, exist_ok=True)

chars = set()
for f in glob.glob(os.path.join(mock, "*.html")):
    chars |= set(open(f, encoding="utf-8").read())
# 숫자, 영문, 흔한 부호는 늘 넣는다
chars |= set(map(chr, range(0x20, 0x7F)))
text = "".join(sorted(c for c in chars if c >= " "))

def save(font, name):
    opt = subset.Options()
    opt.flavor = "woff2"
    opt.layout_features = ["*"]
    opt.name_IDs = [1, 2, 3, 4, 6, 13, 14]
    s = subset.Subsetter(opt)
    s.populate(text=text)
    s.subset(font)
    path = os.path.join(out, name)
    subset.save_font(font, path, opt)
    print(name, os.path.getsize(path) // 1024, "KB")

def static(file, name):
    save(TTFont(os.path.join(src, file)), name)

def variable(file, weight, name):
    f = TTFont(os.path.join(src, file))
    save(instancer.instantiateVariableFont(f, {"wght": weight}), name)

static("Pretendard-Regular.otf", "body-400.woff2")
static("Pretendard-SemiBold.otf", "body-600.woff2")
static("Pretendard-Bold.otf", "body-700.woff2")
# 로고의 영문(mamikids)만 세리프로 쓴다. 한글 제목은 2026-12-14 가족 의견으로 본문과 같은 글꼴
variable("NotoSerifKR[wght].ttf", 700, "a-700.woff2")
print("글자 수:", len(text))
# 로고 견주기(C4c)의 '나': 진짜 간판의 mamikids 와 가까운 굵은 고딕. 영문만 있는 글꼴이라 영문만 담긴다
if os.path.exists(os.path.join(src, "Montserrat[wght].ttf")):
    variable("Montserrat[wght].ttf", 700, "b-700.woff2")
