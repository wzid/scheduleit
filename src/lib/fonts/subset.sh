#!/bin/sh
# Makes the two small fonts from the complete ones (needs fonttools and brotli: pip install
# "fonttools[woff]"). Keeps every character shape, axis and feature the site uses.
set -e
cd "$(dirname "$0")"
from=../../../node_modules/inter-ui/variable
# on by default in browsers, then: tabular-nums, and the four alternates chosen in app.css
# --glyph-names below: macOS aligns letters to pixels by name, without them text looks different
features=calt,ccmp,clig,kern,liga,locl,mark,mkmk,rclt,rlig,rvrn,tnum,ss01,cv01,cv05,cv11

pyftsubset $from/InterVariable.woff2 --flavor=woff2 --glyph-names --layout-features=$features \
  --unicodes=U+20-7E,U+A0-FF,U+2013-2014,U+2018-201A,U+201C-201E,U+2022,U+2026 \
  --output-file=inter-latin.woff2

# italic is only used at weight 400
fonttools varLib.instancer $from/InterVariable-Italic.woff2 wght=400 -o italic.tmp
pyftsubset italic.tmp --flavor=woff2 --glyph-names --layout-features=$features \
  --unicodes=U+20-7E --output-file=inter-latin-italic.woff2
rm italic.tmp
