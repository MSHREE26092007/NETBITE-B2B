import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

out_dir = r"E:\b2b\bondabites"
s1 = Image.open(os.path.join(out_dir, "screen1.png")).convert("RGB")
s2 = Image.open(os.path.join(out_dir, "screen2.png")).convert("RGB")
s3 = Image.open(os.path.join(out_dir, "screen3.png")).convert("RGB")


def remove_dark_bg_smooth(pil_img, thresh=24, feather=14, crop_bottom=0, crop_top=0):
    if crop_top or crop_bottom:
        w, h = pil_img.size
        pil_img = pil_img.crop((0, crop_top, w, h - crop_bottom))
    arr = np.array(pil_img.convert("RGBA"), dtype=np.float32)
    rgb = arr[:, :, :3]
    lum = np.max(rgb, axis=2)
    # Remove dark background & faint dark steam halos
    alpha = np.clip((lum - thresh) / float(feather), 0.0, 1.0)
    arr[:, :, 3] = alpha * 255.0
    res = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
    bbox = res.getbbox()
    return res.crop(bbox) if bbox else res


# 1. Clean Ingredients & Addons from s1
# Look at crop_ing_row.png:
# The bowls sit centered at y=995 with outer rim ~58px; orange UI circle is OUTSIDE the bowl (radius ~72px)
# Except checkmark orange circle is at top-right (dx=+45, dy=-45).
# Let's inspect exact y range of each bowl by removing orange ring & checkmark pixels!
def clean_bowl_icon(im, cx, cy, r_mask, remove_top_right_orange=True):
    box = (cx - r_mask, cy - r_mask, cx + r_mask, cy + r_mask)
    crop = im.crop(box).convert("RGBA")
    arr = np.array(crop, dtype=np.float32)
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt((xx - w / 2.0) ** 2 + (yy - h / 2.0) ** 2)

    # Outer circular clip
    a = np.clip((r_mask - 1.5 - dist) / 3.0, 0.0, 1.0)

    rgb = arr[:, :, :3]
    lum = np.max(rgb, axis=2)
    # Remove dark black ring gap inside outer circle (dist > r_mask * 0.72 and lum < 24)
    bg_a = np.where(dist > r_mask * 0.65, np.clip((lum - 18.0) / 10.0, 0.0, 1.0), 1.0)
    a = a * bg_a

    # Also remove top-right orange ring/checkmark remnant if present in outer quadrant
    if remove_top_right_orange:
        R, G, B = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
        is_ui_orange = (R > 195) & (G > 70) & (G < 145) & (B < 45)
        is_ui_white_check = (R > 220) & (G > 220) & (B > 220) & (xx > w * 0.65) & (yy < h * 0.35)
        outer_ring_zone = dist > (r_mask * 0.80)
        tr_zone = (xx > w * 0.62) & (yy < h * 0.38) & (dist > r_mask * 0.68)
        remove_mask = (is_ui_orange & (outer_ring_zone | tr_zone)) | is_ui_white_check
        a = np.where(remove_mask, 0.0, a)

    # Smooth any remaining grey ring around outer edge (dist > r_mask * 0.86)
    is_grey_ring = (dist > r_mask * 0.86) & (np.abs(rgb[:, :, 0] - rgb[:, :, 2]) < 18) & (lum > 70)
    a = np.where(is_grey_ring, 0.0, a)

    arr[:, :, 3] = a * 255.0
    res = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
    bbox = res.getbbox()
    return res.crop(bbox) if bbox else res


# Measured exact bowl centers from s1 (shift cy slightly down by +4px to center on bowl)
ings = [
    ("ing-maida", 177, 996, 56),
    ("ing-onion", 372, 996, 56),
    ("ing-chilli", 566, 996, 56),
    ("ing-cumin", 762, 991, 56),
]
for name, cx, cy, r in ings:
    im = clean_bowl_icon(s1, cx, cy, r)
    im.save(os.path.join(out_dir, f"{name}.png"))
    print(f"Cleaned {name}.png: {im.size}")

addons = [
    ("addon-vadai", 155, 1332, 54),
    ("addon-bajji", 321, 1332, 54),
    ("addon-chutney-coconut", 483, 1332, 54),
    ("addon-chutney-mint", 638, 1332, 54),
    ("addon-chutney-tomato", 792, 1332, 54),
]
for name, cx, cy, r in addons:
    im = clean_bowl_icon(s1, cx, cy, r)
    im.save(os.path.join(out_dir, f"{name}.png"))
    print(f"Cleaned {name}.png: {im.size}")

for c_name in ["coconut", "mint", "tomato"]:
    Image.open(os.path.join(out_dir, f"addon-chutney-{c_name}.png")).save(
        os.path.join(out_dir, f"plate-chutney-{c_name}.png")
    )

# 2. Clean Sides from s2 and s3 without any card text or grey card border
# In s2 ("Add a side?" cards): text "Medu Vadai" starts around y=775, food ends around y=762!
# Wait: inspect exact bottom of food in s2 side-vadai & side-bajji
s2_vadai = s2.crop((108, 582, 378, 760))
clean_s2_vadai = remove_dark_bg_smooth(s2_vadai, thresh=24, feather=12)
clean_s2_vadai.save(os.path.join(out_dir, "side-vadai.png"))

s2_bajji = s2.crop((438, 582, 686, 760))
clean_s2_bajji = remove_dark_bg_smooth(s2_bajji, thresh=24, feather=12)
clean_s2_bajji.save(os.path.join(out_dir, "side-bajji.png"))
print("Cleaned side-vadai:", clean_s2_vadai.size, "side-bajji:", clean_s2_bajji.size)

# In s3 ("While you wait" cards):
# Remember card border was y=1227, text "Masala Tea" starts around y=1408, steam goes up to y=1240.
# Threshold thresh=38 removes dark grey card background (#161616 -> ~22) + faint dark steam (<38)!
for name, x1, x2 in [
    ("side-tea", 118, 290),
    ("side-coffee", 384, 558),
    ("side-bonda", 636, 845),
]:
    sub = s3.crop((x1, 1252, x2, 1398))
    clean = remove_dark_bg_smooth(sub, thresh=34, feather=14)
    clean.save(os.path.join(out_dir, f"{name}.png"))
    print(f"Cleaned {name}.png: {clean.size}")

# 3. Clean plate-vadai.png & plate-bajji.png WITHOUT the clay plate rim!
# Look at crop_plate.png (from s1 y=267..902, full width 941):
# Let's inspect s1 directly at y=315..735, x=80..860.
# The clay plate rim sits on the outer oval! Notice the green banana leaf separates the food from the clay rim!
# So we can find the green banana leaf boundary OR exclude pixels outside the banana leaf ellipse!
plate_sub = s1.crop((80, 315, 860, 735))
pa = np.array(plate_sub, dtype=np.float32)
ph, pw = pa.shape[:2]
yy, xx = np.mgrid[0:ph, 0:pw]

# Banana leaf center in plate_sub is roughly (pw/2, ph/2) = (390, 210), leaf semi-axes approx rx=300, ry=175
leaf_ell = np.sqrt(((xx - 392.0) / 292.0) ** 2 + ((yy - 208.0) / 172.0) ** 2)
inside_leaf = leaf_ell < 0.94

# Also exclude the center raw bonda sphere (center approx (395, 165), radius ~120)
bonda_dist = np.sqrt((xx - 395.0) ** 2 + (yy - 165.0) ** 2)
not_bonda = bonda_dist > 118.0

R, G, B = pa[:, :, 0], pa[:, :, 1], pa[:, :, 2]
warm_gold = (R - G) + 0.35 * (R - B)

def save_plate_item(x1, x2, y1, y2, out_name):
    sub_rgb = pa[y1:y2, x1:x2]
    sub_inside = inside_leaf[y1:y2, x1:x2] & not_bonda[y1:y2, x1:x2]
    sub_warm = warm_gold[y1:y2, x1:x2]
    r = sub_rgb[:, :, 0]
    fg = sub_inside & (sub_warm > 22) & (r > 95)
    mask_img = Image.fromarray((fg * 255).astype(np.uint8), mode="L")
    mask_img = mask_img.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.MinFilter(7))
    # Re-apply inside_leaf guard after MaxFilter so it never creeps onto clay rim
    guard = Image.fromarray((sub_inside * 255).astype(np.uint8), mode="L")
    mask_arr = np.minimum(np.array(mask_img), np.array(guard))
    mask_img = Image.fromarray(mask_arr, mode="L").filter(ImageFilter.GaussianBlur(1.2))
    rgba = Image.fromarray(sub_rgb.astype(np.uint8), mode="RGB").convert("RGBA")
    rgba.putalpha(mask_img)
    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    rgba.save(os.path.join(out_dir, out_name))
    print(f"Cleaned {out_name}: {rgba.size}")

# Medu Vadai on left (x: 60..280, y: 40..310 inside plate_sub)
save_plate_item(60, 280, 40, 310, "plate-vadai.png")
# Bajji on right (x: 495..710, y: 55..330 inside plate_sub)
save_plate_item(495, 710, 55, 330, "plate-bajji.png")

# 4. Also clean top 12px of fried-bonda.png if tiny dark steam tip remained
fb = Image.open(os.path.join(out_dir, "fried-bonda.png")).convert("RGBA")
fb_arr = np.array(fb, dtype=np.float32)
fb_h, fb_w = fb_arr.shape[:2]
fyy, fxx = np.mgrid[0:fb_h, 0:fb_w]
# Remove pixels where R < 65 & G < 65 & B < 65 near outer edge (ell > 0.90)
fell = np.sqrt(((fxx - fb_w / 2.0) / (fb_w * 0.50)) ** 2 + ((fyy - fb_h / 2.0) / (fb_h * 0.50)) ** 2)
dark_steam = (fell > 0.88) & (fb_arr[:, :, 0] < 80) & (fb_arr[:, :, 1] < 80)
fb_arr[:, :, 3] = np.where(dark_steam, 0.0, fb_arr[:, :, 3])
fb_clean = Image.fromarray(fb_arr.astype(np.uint8), mode="RGBA")
fb_bbox = fb_clean.getbbox()
if fb_bbox:
    fb_clean = fb_clean.crop(fb_bbox)
fb_clean.save(os.path.join(out_dir, "fried-bonda.png"))
print("Polished fried-bonda.png:", fb_clean.size)
