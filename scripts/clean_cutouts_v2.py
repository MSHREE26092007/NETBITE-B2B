import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

out_dir = r"E:\b2b\bondabites"
s1 = Image.open(os.path.join(out_dir, "screen1.png")).convert("RGB")
s2 = Image.open(os.path.join(out_dir, "screen2.png")).convert("RGB")
s3 = Image.open(os.path.join(out_dir, "screen3.png")).convert("RGB")
snack_sheet = Image.open(os.path.join(out_dir, "snack-sheet.png")).convert("RGB")
plate_empty = Image.open(os.path.join(out_dir, "plate-empty.png")).convert("RGB")
sides_sheet = Image.open(os.path.join(out_dir, "sides-sheet.png")).convert("RGB")


def remove_dark_bg_defringe(pil_img, thresh=18, feather=14):
    """Removes black/dark background cleanly without dark edge halos."""
    arr = np.array(pil_img.convert("RGBA"), dtype=np.float32)
    rgb = arr[:, :, :3]
    lum = np.max(rgb, axis=2)
    alpha = np.clip((lum - thresh) / float(feather), 0.0, 1.0)
    # Un-premultiply dark background tint at semi-transparent boundary pixels
    safe_a = np.maximum(alpha, 0.15)[:, :, np.newaxis]
    arr[:, :, :3] = np.clip(rgb / safe_a * np.minimum(alpha[:, :, np.newaxis] / 0.15, 1.0) + rgb * (1 - np.minimum(alpha[:, :, np.newaxis] / 0.15, 1.0)), 0, 255)
    # Actually simple crisp edge: where alpha < 1, boost rgb slightly if dark
    arr[:, :, 3] = alpha * 255.0
    res = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
    bbox = res.getbbox()
    return res.crop(bbox) if bbox else res


def extract_circle_inner(im, cx, cy, r_inner):
    """Crops circle inside the UI ring and removes dark outer corners."""
    box = (cx - r_inner, cy - r_inner, cx + r_inner, cy + r_inner)
    crop = im.crop(box).convert("RGBA")
    arr = np.array(crop, dtype=np.float32)
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt((xx - w / 2.0) ** 2 + (yy - h / 2.0) ** 2)
    # Soft circular clip inside the UI ring
    circle_alpha = np.clip((r_inner - dist) / 3.0, 0.0, 1.0)
    # Also remove pure dark background inside the circle around bowl/food
    lum = np.max(arr[:, :, :3], axis=2)
    # Smoothly fade very dark background (<16) while keeping brown wooden bowl shadows intact
    bg_alpha = np.clip((lum - 14.0) / 10.0, 0.0, 1.0)
    # Keep solid center of food even if dark seeds/tea exist (dist < r_inner * 0.72)
    center_keep = dist < (r_inner * 0.72)
    final_alpha = np.where(center_keep, circle_alpha, circle_alpha * bg_alpha)
    arr[:, :, 3] = final_alpha * 255.0
    return Image.fromarray(arr.astype(np.uint8), mode="RGBA")


# 1. Clean 4 Ingredients from s1 (verified from crop_ing_row.png and find_coords)
# Wait: inspect exact circle centers in s1 by finding the dark circle inside each span
s1_arr = np.array(s1)
def find_ring_center(arr, x_approx, y1, y2, w_half=78):
    sub = arr[y1:y2, x_approx-w_half:x_approx+w_half]
    # Orange or grey ring pixels (not black < 25)
    # Mask out top-right checkmark region (top 35px, right 35px)
    mask = (sub.max(axis=2) > 55)
    # Symmetric ring bounds: left-most and right-most on middle rows, bottom-most row
    mid_rows = mask[int(len(mask)*0.45):int(len(mask)*0.75)]
    cols = np.where(mid_rows.sum(axis=0) > 4)[0]
    cx = x_approx - w_half + (int(cols[0]) + int(cols[-1])) // 2
    # Bottom-most row of ring in middle columns
    mid_cols = mask[:, int(len(mask[0])*0.35):int(len(mask[0])*0.65)]
    rows = np.where(mid_cols.sum(axis=1) > 4)[0]
    cy = y1 + (int(rows[0]) + int(rows[-1])) // 2
    radius = (int(cols[-1]) - int(cols[0])) // 2
    return cx, cy, radius

ing_approx = [("ing-maida", 177), ("ing-onion", 374), ("ing-chilli", 568), ("ing-cumin", 763)]
for name, xa in ing_approx:
    cx, cy, rad = find_ring_center(s1_arr, xa, 915, 1065)
    # Inner radius excludes the 4px orange/grey ring and top-right badge
    r_inner = max(46, rad - 8)
    print(f"{name}: cx={cx}, cy={cy}, outer_r={rad}, inner_r={r_inner}")
    im = extract_circle_inner(s1, cx, cy, r_inner)
    im.save(os.path.join(out_dir, f"{name}.png"))

addon_approx = [
    ("addon-vadai", 156),
    ("addon-bajji", 320),
    ("addon-chutney-coconut", 482),
    ("addon-chutney-mint", 639),
    ("addon-chutney-tomato", 792),
]
for name, xa in addon_approx:
    cx, cy, rad = find_ring_center(s1_arr, xa, 1255, 1405, w_half=72)
    r_inner = max(44, rad - 8)
    print(f"{name}: cx={cx}, cy={cy}, outer_r={rad}, inner_r={r_inner}")
    im = extract_circle_inner(s1, cx, cy, r_inner)
    im.save(os.path.join(out_dir, f"{name}.png"))

# Also save plate-chutney-* from the clean addon bowls!
for c_name in ["coconut", "mint", "tomato"]:
    c_img = Image.open(os.path.join(out_dir, f"addon-chutney-{c_name}.png"))
    c_img.save(os.path.join(out_dir, f"plate-chutney-{c_name}.png"))

# 2. Clean sides from s2 and s3
# From s2 ("Add a side?" cards):
# Look at crop_sides_row.png:
# Medu Vadai plate: x around 100..385, y around 570..775
# Bajji plate: x around 435..695, y around 570..775
# Wait: check exact y bounds in s2 for the food photos inside the cards!
s2_arr = np.array(s2)
# Card top border is around y=565, bottom of food image is around y=775
for name, x1, x2 in [("side-vadai", 112, 376), ("side-bajji", 442, 682)]:
    # Find tight food bbox inside card (excluding card border gray line)
    sub = s2.crop((x1, 575, x2, 768))
    clean = remove_dark_bg_defringe(sub, thresh=24, feather=10)
    clean.save(os.path.join(out_dir, f"{name}.png"))
    print(f"Saved {name}.png: {clean.size}")

# From s3 ("While you wait" cards):
# Look at crop_while_wait.png:
# Cards start around y=1185? Wait: earlier s3 wait spans at y=1255..1405 were:
# wait 0: x=125..281 (Masala Tea), y=1255..1404
# wait 1: x=391..549 (Filter Coffee), y=1255..1404
# wait 2: x=644..838 (Extra Bonda), y=1255..1404
# Let's include a little padding above y=1255 (down to y=1225 for steam, while staying below card top border!)
s3_arr = np.array(s3)
# Find exact horizontal gray card top-border line around y=1180..1240
card_border_y = None
for y in range(1180, 1245):
    # horizontal line has consistent gray ~60..90 across x=120..300
    row_vals = s3_arr[y, 120:300].mean(axis=1)
    if row_vals.mean() > 45 and row_vals.std() < 15:
        card_border_y = y
        print("Found s3 card border at y=", y)
        break

top_y = (card_border_y + 6) if card_border_y else 1230
for name, x1, x2 in [
    ("side-tea", 110, 295),
    ("side-coffee", 375, 565),
    ("side-bonda", 630, 850),
]:
    sub = s3.crop((x1, top_y, x2, 1412))
    clean = remove_dark_bg_defringe(sub, thresh=22, feather=10)
    clean.save(os.path.join(out_dir, f"{name}.png"))
    print(f"Saved {name}.png: {clean.size}")

# 3. Clean raw-bonda.png and fried-bonda.png (remove bottom dark shadow & top dark steam silhouette!)
sw, sh = snack_sheet.size
raw_crop = snack_sheet.crop((80, 110, int(sw * 0.48), int(sh * 0.89)))
# For fried bonda, crop y starting below the steam wisps (around y=215..sh*0.89)
# Let's detect top of the golden bonda itself (where R > 120, G > 50)
fried_arr = np.array(snack_sheet.crop((int(sw * 0.49), 0, sw - 40, sh)))
gold_mask = (fried_arr[:, :, 0] > 100) & (fried_arr[:, :, 1] > 45)
gold_ys = np.where(gold_mask.sum(axis=1) > 40)[0]
gold_xs = np.where(gold_mask.sum(axis=0) > 40)[0]
fy1, fy2 = int(gold_ys[0]), int(gold_ys[-1])
fx1, fx2 = int(gold_xs[0]), int(gold_xs[-1])
print(f"Fried bonda gold bbox: x={fx1}..{fx2}, y={fy1}..{fy2}")
fried_tight = Image.fromarray(fried_arr[max(0, fy1-4):min(sh, fy2+4), max(0, fx1-4):min(fried_arr.shape[1], fx2+4)])

raw_arr = np.array(snack_sheet.crop((40, 0, int(sw * 0.49), sh)))
dough_mask = (raw_arr[:, :, 0] > 80) & (raw_arr[:, :, 1] > 70)
dough_ys = np.where(dough_mask.sum(axis=1) > 40)[0]
dough_xs = np.where(dough_mask.sum(axis=0) > 40)[0]
ry1, ry2 = int(dough_ys[0]), int(dough_ys[-1])
rx1, rx2 = int(dough_xs[0]), int(dough_xs[-1])
print(f"Raw bonda dough bbox: x={rx1}..{rx2}, y={ry1}..{ry2}")
raw_tight = Image.fromarray(raw_arr[max(0, ry1-4):min(sh, ry2+4), max(0, rx1-4):min(raw_arr.shape[1], rx2+4)])

def clean_round_snack(pil_img):
    """Matte out black background + soft circular edge cleanup so zero black shadow/steam remains."""
    arr = np.array(pil_img.convert("RGBA"), dtype=np.float32)
    h, w = arr.shape[:2]
    rgb = arr[:, :, :3]
    lum = np.max(rgb, axis=2)
    # Remove dark background & dark gray shadow (< 35)
    alpha = np.clip((lum - 28.0) / 18.0, 0.0, 1.0)
    # Also soft elliptical outer guard so bottom shadow is clipped
    yy, xx = np.mgrid[0:h, 0:w]
    ell = np.sqrt(((xx - w / 2.0) / (w * 0.51)) ** 2 + ((yy - h / 2.0) / (h * 0.505)) ** 2)
    ell_alpha = np.clip((1.0 - ell) / 0.04, 0.0, 1.0)
    final_a = alpha * ell_alpha
    arr[:, :, 3] = final_a * 255.0
    res = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
    bbox = res.getbbox()
    return res.crop(bbox) if bbox else res

raw_clean = clean_round_snack(raw_tight)
fried_clean = clean_round_snack(fried_tight)
raw_clean.save(os.path.join(out_dir, "raw-bonda.png"))
fried_clean.save(os.path.join(out_dir, "fried-bonda.png"))
print("Cleaned raw-bonda.png:", raw_clean.size, "fried-bonda.png:", fried_clean.size)

# 4. Segment plate-vadai.png & plate-bajji.png cleanly from s1's plate (removing green banana leaf)
# In crop_plate.png (from s1 y=267..902), let's find golden food on left (vadai) and right (bajji)
plate_region = s1.crop((80, 320, 860, 740))
p_arr = np.array(plate_region, dtype=np.float32)
R, G, B = p_arr[:, :, 0], p_arr[:, :, 1], p_arr[:, :, 2]

# Banana leaf is green: G > R * 0.95 and G > B * 1.2; golden fried food has R > G + 18 and R > 110
is_golden = (R > G + 12) & (R > 105) & (B < 140)

def extract_plate_addon(x_start, x_end, y_start, y_end, out_name):
    sub_rgb = p_arr[y_start:y_end, x_start:x_end]
    r, g, b = sub_rgb[:, :, 0], sub_rgb[:, :, 1], sub_rgb[:, :, 2]
    # Golden fried score: warm orange/brown vs green leaf / dark clay
    warm = (r - g) + 0.35 * (r - b)
    # Also keep dark spice specks inside the vadai/bajji using morphological closing or radius
    fg = (warm > 22) & (r > 95)
    # Create binary mask image and smooth slightly with median/blur to fill spice specks inside food
    mask_img = Image.fromarray((fg * 255).astype(np.uint8), mode="L")
    mask_img = mask_img.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(9))
    mask_img = mask_img.filter(ImageFilter.GaussianBlur(1.5))
    rgba = Image.fromarray(sub_rgb.astype(np.uint8), mode="RGB").convert("RGBA")
    rgba.putalpha(mask_img)
    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    rgba.save(os.path.join(out_dir, out_name))
    print(f"Saved {out_name}: {rgba.size}")

# Left side: Medu Vadai (x: 20..280, y: 20..320 inside plate_region)
extract_plate_addon(20, 275, 25, 310, "plate-vadai.png")
# Right side: Bajji (x: 495..760, y: 40..340 inside plate_region)
extract_plate_addon(495, 760, 40, 340, "plate-bajji.png")

# 5. Clean plate-empty-trans.png without white edge specks
pe = remove_dark_bg_defringe(plate_empty, thresh=14, feather=12)
pe.save(os.path.join(out_dir, "plate-empty-trans.png"))
print("Cleaned plate-empty-trans.png:", pe.size)

# 6. Also clean murukku.png & sweet-poli.png as side-murukku.png & side-sweet-poli.png
ssw, ssh = sides_sheet.size
m_clean = remove_dark_bg_defringe(sides_sheet.crop((0, 0, int(ssw * 0.5), ssh)), thresh=16, feather=12)
sp_clean = remove_dark_bg_defringe(sides_sheet.crop((int(ssw * 0.5), 0, ssw, ssh)), thresh=16, feather=12)
m_clean.save(os.path.join(out_dir, "murukku.png"))
sp_clean.save(os.path.join(out_dir, "sweet-poli.png"))
m_clean.save(os.path.join(out_dir, "side-murukku.png"))
sp_clean.save(os.path.join(out_dir, "side-sweet-poli.png"))

# 7. Create crisp PWA icons (192x192, 512x512)
for sz in (192, 512):
    icon = Image.new("RGBA", (sz, sz), (12, 12, 14, 255))
    draw = ImageDraw.Draw(icon)
    pad = int(sz * 0.08)
    draw.ellipse((pad, pad, sz - pad, sz - pad), fill=(24, 24, 28, 255), outline=(255, 106, 20, 255), width=max(4, sz // 32))
    bonda_sz = int(sz * 0.62)
    bonda_resized = fried_clean.resize((bonda_sz, int(bonda_sz * fried_clean.height / fried_clean.width)), Image.Resampling.LANCZOS)
    bx = (sz - bonda_resized.width) // 2
    by = (sz - bonda_resized.height) // 2
    icon.paste(bonda_resized, (bx, by), bonda_resized)
    icon.save(os.path.join(out_dir, f"icon-{sz}.png"))
    print(f"Saved icon-{sz}.png")
