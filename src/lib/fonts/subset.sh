#!/bin/sh
# Makes the two small fonts from the complete ones (needs fonttools and brotli: pip install
# "fonttools[woff]"). Keeps every character shape, axis and feature the site uses.
set -e
cd "$(dirname "$0")"
from=../../../node_modules/inter-ui/variable
# on by default in browsers, then: tabular-nums, and the four alternates chosen in app.css
# --glyph-names below: macOS aligns letters to pixels by name, without them text looks different
features=calt,ccmp,clig,kern,liga,locl,mark,mkmk,rclt,rlig,rvrn,tnum,ss01,cv01,cv05,cv11

subset() { # <from> <to> <characters>
  pyftsubset "$1" --flavor=woff2 --glyph-names --layout-features=$features --unicodes=$3 --output-file="$2"
}

# what the site itself needs: ASCII, no-break space, quotes, dashes, bullet, ellipsis, minus
subset $from/InterVariable.woff2 inter-latin.woff2 \
  U+20-7E,U+A0,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+2212
# the other letters of European names
subset $from/InterVariable.woff2 inter-latin-ext.woff2 U+A1-17F,U+218-21B,U+1E9E,U+20AC

# italic is only used at weight 400
fonttools varLib.instancer $from/InterVariable-Italic.woff2 wght=400 -o italic.tmp
subset italic.tmp inter-latin-italic.woff2 U+20-7E
rm italic.tmp
