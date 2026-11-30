#!/usr/bin/env python3
"""Make the digits-only display font the site ships inline (src/vendor/digits.woff2).

Bricolage Grotesque (SIL Open Font License 1.1, src/vendor/LICENSE-bricolage) cut down to 0-9 and the few marks
numbers use, weights 600-800 at one optical size: about 5 KB, so big numbers get their own face and the page still
works offline. Input: the latin variable woff2 from Google Fonts.
Usage: python3 scripts/font_digits.py path/to/bricolage-latin.woff2
"""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

src = sys.argv[1]
out = Path(__file__).resolve().parent.parent / 'src' / 'vendor' / 'digits.woff2'
f = TTFont(src)
f = instancer.instantiateVariableFont(f, {'opsz': 32, 'wght': (600, 800)})
opts = subset.Options()
opts.flavor = 'woff2'
opts.layout_features = ['tnum', 'kern']
opts.name_IDs = [0, 1, 2]
opts.notdef_outline = False
s = subset.Subsetter(opts)
s.populate(text='0123456789.,/+-%:~→−– ')
s.subset(f)
f.flavor = 'woff2'
f.save(out)
print(out, out.stat().st_size, 'bytes')
