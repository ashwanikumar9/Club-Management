"""Lays screenshots side by side so several screens can be judged at once."""
import sys
from PIL import Image, ImageDraw
out, w, *files = sys.argv[1:]
w = int(w)
ims = []
for f in files:
    im = Image.open(f).convert("RGB")
    ims.append((f, im.resize((w, int(im.height * w / im.width)))))
h = max(i.height for _, i in ims) + 22
sheet = Image.new("RGB", ((w + 10) * len(ims), h), "#888")
d = ImageDraw.Draw(sheet)
for n, (f, im) in enumerate(ims):
    sheet.paste(im, (n * (w + 10), 22))
    d.text((n * (w + 10) + 4, 4), f.split("/")[-1], fill="white")
sheet.save(out)
