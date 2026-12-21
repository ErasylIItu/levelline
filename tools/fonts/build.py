# -*- coding: utf-8 -*-
# Makes the small web fonts the site loads from the full .ttf files in fonts/ (the .ttf files are not deployed).
#   python3 -m venv /tmp/fv && /tmp/fv/bin/pip install fonttools brotli && /tmp/fv/bin/python tools/fonts/build.py
# Onest.woff2: the whole font, only packed better. Banner.woff2: Playfair Display, bold, English letters only, for the
# words "English Course" in the student's banner. Its licence (OFL) does not allow a changed copy to keep the name
# "Playfair Display", so the family is called "LL Banner".
import os
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'fonts'))
f = TTFont('Onest.ttf'); f.flavor = 'woff2'; f.save('Onest.woff2')

f = instantiateVariableFont(TTFont('PlayfairDisplay.ttf'), {'wght': 700})
s = subset.Subsetter(subset.Options()); s.populate(unicodes=range(0x20, 0x7f)); s.subset(f)
for r in list(f['name'].names):
    if r.nameID in (1, 4, 16): r.string = 'LL Banner'
    elif r.nameID in (3, 6): r.string = 'LLBanner-Bold'
    elif r.nameID in (21, 25): f['name'].names.remove(r)
f.flavor = 'woff2'; f.save('Banner.woff2')
for n in ('Onest', 'Banner'): print(n, os.path.getsize(n + '.woff2'))
