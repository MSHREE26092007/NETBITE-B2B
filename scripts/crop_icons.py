from PIL import Image, ImageDraw
import numpy as np

s1 = Image.open(r"E:\b2b\bondabites\screen1.png")
w, h = s1.size

# In screen1, ingredients row is roughly y: 960 to 1120.
# 4 buttons spaced evenly across 941px width.
# Centers are approximately:
# x: w * (2*i + 1) / 8 -> for i in 0, 1, 2, 3:
# x0 ≈ 117, x1 ≈ 352, x2 ≈ 588, x3 ≈ 823
# Radius is about 55-65px.

# Let's test circular crops around these centers:
def crop_circle(im, cx, cy, r):
    box = (cx - r, cy - r, cx + r, cy + r)
    cropped = im.crop(box)
    mask = Image.new('L', (2*r, 2*r), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((0, 0, 2*r, 2*r), fill=255)
    result = Image.new('RGBA', (2*r, 2*r), (0, 0, 0, 0))
    result.paste(cropped, (0, 0), mask=mask)
    return result

# Ingredients:
# Let's inspect y around 1030
# Addons:
# 5 buttons spaced evenly across width:
# for i in 0..4: w * (2*i + 1) / 10 -> x ≈ 94, 282, 470, 658, 846
# y around 1300

ings = [
    ("ing-maida", 118, 1028, 62),
    ("ing-onion", 353, 1028, 62),
    ("ing-chilli", 588, 1028, 62),
    ("ing-cumin", 823, 1028, 62),
]

for name, cx, cy, r in ings:
    img = crop_circle(s1, cx, cy, r)
    img.save(f"E:/b2b/bondabites/{name}.png")
    print(f"Saved {name}.png")

addons = [
    ("addon-vadai", 95, 1290, 58),
    ("addon-bajji", 283, 1290, 58),
    ("addon-chutney-coconut", 471, 1290, 58),
    ("addon-chutney-mint", 659, 1290, 58),
    ("addon-chutney-tomato", 847, 1290, 58),
]

for name, cx, cy, r in addons:
    img = crop_circle(s1, cx, cy, r)
    img.save(f"E:/b2b/bondabites/{name}.png")
    print(f"Saved {name}.png")
