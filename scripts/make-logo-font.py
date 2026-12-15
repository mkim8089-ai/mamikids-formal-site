#!/usr/bin/env python3
"""글자 로고(mamikids)에 쓰는 세리프 글꼴 파일을 만든다.

시안에서 쓰던 docs/시안/fonts/a-700.woff2(Noto Serif KR 700, SIL Open Font License 1.1)에서
영문과 숫자만 남겨 src/fonts/logo/logo-700.woff2 로 줄인다. 한글은 제목도 본문도 Pretendard 라서 넣지 않는다.
로고 파일이 오거나 로고 글자(가, 나)가 바뀌면 이 파일도 바꾼다.

쓰는 법:  python3 scripts/make-logo-font.py      필요한 것:  pip install fonttools brotli
"""
import os
from fontTools import subset
from fontTools.ttLib import TTFont

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(root, "docs/시안/fonts/a-700.woff2")
out = os.path.join(root, "src/fonts/logo/logo-700.woff2")
os.makedirs(os.path.dirname(out), exist_ok=True)
opt = subset.Options()
opt.flavor = "woff2"
opt.layout_features = ["kern", "liga"]
font = TTFont(src)
s = subset.Subsetter(opt)
s.populate(text="".join(map(chr, range(0x20, 0x7F))))
s.subset(font)
subset.save_font(font, out, opt)
print(out, os.path.getsize(out) // 1024, "KB")
