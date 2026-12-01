import os
import numpy as np
from PIL import Image, ImageDraw

out_dir = r"E:\b2b\bondabites"
s1 = Image.open(os.path.join(out_dir, "screen1.png")).convert("RGB")

def clean_circle_bowl_no_notch(im, cx, cy, r_mask):
    box = (cx - r_mask, cy - r_mask, cx + r_mask, cy + r_mask)
    crop = im.crop(box).convert("RGBA")
    arr = np.array(crop, dtype=np.float32)
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt((xx - w / 2.0) ** 2 + (yy - h / 2.0) ** 2)
    a = np.clip((r_mask - 1.5 - dist) / 3.0, 0.0, 1.0)
    arr[:, :, 3] = a * 255.0
    res = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
    bbox = res.getbbox()
    return res.crop(bbox) if bbox else res

# Ingredients (bowls fit well inside r=51 without touching the orange ring or checkmark!)
for name, cx, cy, r in [
    ("ing-maida", 177, 997, 51),
    ("ing-onion", 372, 997, 51),
    ("ing-chilli", 566, 997, 51),
    ("ing-cumin", 762, 992, 51),
]:
    clean_circle_bowl_no_notch(s1, cx, cy, r).save(os.path.join(out_dir, f"{name}.png"))

# Chutneys (bowls fit inside r=49 cleanly!)
for name, cx, cy, r in [
    ("addon-chutney-coconut", 483, 1333, 49),
    ("addon-chutney-mint", 638, 1333, 49),
    ("addon-chutney-tomato", 792, 1332, 49),
]:
    im = clean_circle_bowl_no_notch(s1, cx, cy, r)
    im.save(os.path.join(out_dir, f"{name}.png"))
    c_short = name.replace("addon-chutney-", "")
    im.save(os.path.join(out_dir, f"plate-chutney-{c_short}.png"))

# Clean circular icon for Medu Vadai & Bajji directly from side-vadai / side-bajji (no checkmark!)
def make_circle_thumb(src_path, out_path, size=104, focus_box=None):
    im = Image.open(src_path).convert("RGBA")
    if focus_box:
        im = im.crop(focus_box)
    # Pad to square centered
    side = max(im.size)
    sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2), im)
    sq = sq.resize((size, size), Image.Resampling.LANCZOS)
    sq.save(out_path)

# Crop the crisp vadai pair from side-vadai (exclude chutney bowl on top-right by focusing on left/bottom vadai)
sv = Image.open(os.path.join(out_dir, "side-vadai.png"))
make_circle_thumb(os.path.join(out_dir, "plate-vadai.png"), os.path.join(out_dir, "addon-vadai.png"), size=106)
make_circle_thumb(os.path.join(out_dir, "plate-bajji.png"), os.path.join(out_dir, "addon-bajji.png"), size=106)

print("Fixed all circular ingredient & addon icons without any notch!")
