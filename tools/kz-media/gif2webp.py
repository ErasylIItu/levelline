# Turns every GIF in files/ into an animated WebP in out/ (same folder and name, .webp instead of .gif).
# The animation, frame times and the loop stay; a WebP that is not at least 20 % smaller is not used (map says "keep").
# Writes map.json: { "<name>.gif": "<name>.webp" | null }.
#   python -X utf8 tools/kz-media/gif2webp.py [quality=75] [only one name]
import json, os, sys
from PIL import Image, ImageSequence

here = os.path.dirname(os.path.abspath(__file__))
src, out = os.path.join(here, 'files'), os.path.join(here, 'out')
quality = int(sys.argv[1]) if len(sys.argv) > 1 else 75
only = sys.argv[2] if len(sys.argv) > 2 else None
result, before, after = {}, 0, 0
for root, _, names in os.walk(src):
    for n in sorted(names):
        if not n.lower().endswith('.gif'):
            continue
        rel = os.path.relpath(os.path.join(root, n), src).replace('\\', '/')
        if only and rel != only:
            continue
        im = Image.open(os.path.join(root, n))
        frames, times = [], []
        for f in ImageSequence.Iterator(im):
            frames.append(f.convert('RGBA'))
            times.append(max(20, int(f.info.get('duration', im.info.get('duration', 100)) or 100)))
        target = os.path.join(out, rel[:-4] + '.webp')
        os.makedirs(os.path.dirname(target), exist_ok=True)
        frames[0].save(target, 'WEBP', save_all=True, append_images=frames[1:], duration=times,
                       loop=im.info.get('loop', 0), quality=quality, method=4)
        a, b = os.path.getsize(os.path.join(root, n)), os.path.getsize(target)
        good = b <= a * 0.8
        if not good:
            os.remove(target)
        result[rel] = rel[:-4] + '.webp' if good else None
        before += a
        after += b if good else a
        print(f'{rel}  {len(frames)} frames  {a / 1048576:.2f} MB -> {b / 1048576:.2f} MB{"" if good else "  (kept GIF)"}', flush=True)
if not only:
    with open(os.path.join(here, 'map.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
print(f'total {before / 1048576:.1f} MB -> {after / 1048576:.1f} MB, {sum(1 for v in result.values() if v)} of {len(result)} converted')
