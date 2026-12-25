#!/usr/bin/env python3
"""화면용 폰트를 기본 글자와 한자로 나눠 WOFF2 로 만든다.

사용: python3 scripts/split-web-font.py 원본.otf 출력폴더 [--url-prefix /storage/library/]
필요: pip install fonttools brotli

출력 폴더에 <원본이름>.base.<해시>.woff2 와 <원본이름>.han.<해시>.woff2 를 만들고,
library_fonts.web_sources 에 넣을 JSON 을 표준 출력으로 낸다. 한자가 없는 폰트는 한 파일만 만든다.
원본은 PDF 외곽선에 계속 쓰이므로 지우지 않는다.
"""
import argparse
import hashlib
import json
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

HAN = [(0x2E80, 0x2FDF), (0x3400, 0x4DBF), (0x4E00, 0x9FFF), (0xF900, 0xFAFF), (0x20000, 0x3FFFF)]
# HAN 의 여집합 — 어떤 글자도 두 조각에 겹치거나 빠지지 않는다
BASE = [(0x0, 0x2E7F), (0x2FE0, 0x33FF), (0x4DC0, 0x4DFF), (0xA000, 0xF8FF), (0xFB00, 0x1FFFF), (0x40000, 0x10FFFF)]


def css_range(ranges):
    return ", ".join(f"U+{a:X}-{b:X}" for a, b in ranges)


def build(source, codepoints):
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.notdef_outline = True
    font = subset.load_font(str(source), options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=codepoints)
    subsetter.subset(font)
    return font, options


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("source", type=Path)
    parser.add_argument("outdir", type=Path)
    parser.add_argument("--url-prefix", default="/storage/library/")
    args = parser.parse_args()

    codepoints = set(TTFont(args.source).getBestCmap())
    han = {c for c in codepoints if any(a <= c <= b for a, b in HAN)}
    parts = [("base", codepoints - han, BASE), ("han", han, HAN)] if han else [("base", codepoints, None)]

    args.outdir.mkdir(parents=True, exist_ok=True)
    sources = []
    for label, chars, ranges in parts:
        font, options = build(args.source, chars)
        tmp = args.outdir / f".{args.source.stem}.{label}.tmp"
        subset.save_font(font, str(tmp), options)
        digest = hashlib.sha256(tmp.read_bytes()).hexdigest()[:8]
        name = f"{args.source.stem}.{label}.{digest}.woff2"
        tmp.replace(args.outdir / name)
        entry = {"url": args.url_prefix + name}
        if ranges:
            entry["unicodeRange"] = css_range(ranges)
        sources.append(entry)
    print(json.dumps(sources, ensure_ascii=False))


if __name__ == "__main__":
    main()
