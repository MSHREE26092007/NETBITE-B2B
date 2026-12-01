import os
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

out_dir = r"E:\b2b\bondabites"
s1 = Image.open(os.path.join(out_dir, "screen1.png")).convert("RGB")
s2 = Image.open(os.path.join(out_dir, "screen2.png")).convert("RGB")
s3 = Image.open(os.path.join(out_dir, "screen3.png")).convert("RGB")


def floodfill_dark_bg(pil_img, bg_thresh=36, feather_radius=1.2):
    """Flood-fills dark background ONLY from outer image borders so interior dark pixels stay 100% solid."""
    rgba = pil_img.convert("RGBA")
    arr = np.array(rgba)
    h, w, _ = arr.shape
    lum = arr[:, :, :3].max(axis=2)

    visited = np.zeros((h, w), dtype=bool)
    is_bg = np.zeros((h, w), dtype=bool)
    q = deque()

    # Seed from all 4 borders where pixel is dark
    for x in range(w):
        if lum[0, x] <= bg_thresh:
            visited[0, x] = True
            q.append((0, x))
        if lum[h - 1, x] <= bg_thresh:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if lum[y, 0] <= bg_thresh:
            visited[y, 0] = True
            q.append((y, 0))
        if lum[y, w - 1] <= bg_thresh:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        is_bg[cy, cx] = True
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx]:
                if lum[ny, nx] <= bg_thresh:
                    visited[ny, nx] = True
                    q.append((ny, nx))

    alpha = np.where(is_bg, 0, 255).astype(np.uint8)
    mask_img = Image.fromarray(alpha, mode="L")
    if feather_radius > 0:
        mask_img = mask_img.filter(ImageFilter.GaussianBlur(feather_radius))
    rgba.putalpha(mask_img)
    bbox = rgba.getbbox()
    return rgba.crop(bbox) if bbox else rgba


# 1. Clean 4 Ingredients & 5 Addons from s1 (pure inner circle without eating golden food!)
def clean_circle_bowl(im, cx, cy, r_mask, top_clip=0):
    box = (cx - r_mask, cy - r_mask, cx + r_mask, cy + r_mask)
    crop = im.crop(box).convert("RGBA")
    arr = np.array(crop, dtype=np.float32)
    h, w = arr.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.sqrt((xx - w / 2.0) ** 2 + (yy - h / 2.0) ** 2)

    # Smooth circular clip
    a = np.clip((r_mask - 1.5 - dist) / 3.0, 0.0, 1.0)

    # Floodfill outer dark ring gap from border of the circle crop
    lum = arr[:, :, :3].max(axis=2)
    # Remove very dark outer pixels near ring edge (dist > r_mask * 0.72 and lum < 25)
    outer_dark = (dist > r_mask * 0.72) & (lum < 25)
    a = np.where(outer_dark, 0.0, a)

    # If top-right orange checkmark edge slightly intrudes at dist > r_mask * 0.76 in top-right quadrant
    tr_corner = (xx > w * 0.68) & (yy < h * 0.32) & (dist > r_mask * 0.76)
    a = np.where(tr_corner, 0.0, a)

    if top_clip > 0:
        a[:top_clip, :] = 0.0

    arr[:, :, 3] = a * 255.0
    res = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
    bbox = res.getbbox()
    return res.crop(bbox) if bbox else res


ings = [
    ("ing-maida", 177, 996, 54),
    ("ing-onion", 372, 996, 54),
    ("ing-chilli", 566, 996, 54),
    ("ing-cumin", 762, 991, 54),
]
for name, cx, cy, r in ings:
    im = clean_circle_bowl(s1, cx, cy, r)
    im.save(os.path.join(out_dir, f"{name}.png"))

addons = [
    ("addon-vadai", 155, 1332, 52),
    ("addon-bajji", 321, 1332, 52),
    ("addon-chutney-coconut", 483, 1332, 52),
    ("addon-chutney-mint", 638, 1332, 52),
    ("addon-chutney-tomato", 792, 1330, 52),
]
for name, cx, cy, r in addons:
    im = clean_circle_bowl(s1, cx, cy, r)
    im.save(os.path.join(out_dir, f"{name}.png"))

for c_name in ["coconut", "mint", "tomato"]:
    Image.open(os.path.join(out_dir, f"addon-chutney-{c_name}.png")).save(
        os.path.join(out_dir, f"plate-chutney-{c_name}.png")
    )

# 2. Clean Sides from s2 and s3 using border flood-fill (ZERO interior holes!)
s2_vadai = floodfill_dark_bg(s2.crop((106, 582, 380, 760)), bg_thresh=38)
s2_vadai.save(os.path.join(out_dir, "side-vadai.png"))

s2_bajji = floodfill_dark_bg(s2.crop((436, 582, 688, 760)), bg_thresh=38)
s2_bajji.save(os.path.join(out_dir, "side-bajji.png"))

# Also s3 sides (crop top steam lightly above y=1262 so steam silhouette isn't gray block; CSS renders live steam!)
for name, x1, x2, y1 in [
    ("side-tea", 118, 290, 1264),
    ("side-coffee", 384, 558, 1260),
    ("side-bonda", 636, 845, 1255),
]:
    sub = s3.crop((x1, y1, x2, 1398))
    clean = floodfill_dark_bg(sub, bg_thresh=42)
    clean.save(os.path.join(out_dir, f"{name}.png"))

# 3. Clean plate-vadai.png & plate-bajji.png with larger center exclusion radius (134px)
plate_sub = s1.crop((80, 315, 860, 735))
pa = np.array(plate_sub, dtype=np.float32)
ph, pw = pa.shape[:2]
yy, xx = np.mgrid[0:ph, 0:pw]

leaf_ell = np.sqrt(((xx - 392.0) / 288.0) ** 2 + ((yy - 208.0) / 168.0) ** 2)
inside_leaf = leaf_ell < 0.94

bonda_dist = np.sqrt((xx - 395.0) ** 2 + (yy - 165.0) ** 2)
not_bonda = bonda_dist > 136.0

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
    guard = Image.fromarray((sub_inside * 255).astype(np.uint8), mode="L")
    mask_arr = np.minimum(np.array(mask_img), np.array(guard))
    mask_img = Image.fromarray(mask_arr, mode="L").filter(ImageFilter.GaussianBlur(1.0))
    rgba = Image.fromarray(sub_rgb.astype(np.uint8), mode="RGB").convert("RGBA")
    rgba.putalpha(mask_img)
    bbox = rgba.getbbox()
    if bbox:
        rgba = rgba.crop(bbox)
    rgba.save(os.path.join(out_dir, out_name))
    print(f"Cleaned {out_name}: {rgba.size}")


save_plate_item(60, 270, 40, 310, "plate-vadai.png")
save_plate_item(505, 710, 55, 330, "plate-bajji.png")

# 4. Remove temporary debug crop_*.png files from E:\b2b\bondabites so folder is pristine & flat!
for tmp in [
    "crop_addon_row.png",
    "crop_chef.png",
    "crop_ing_row.png",
    "crop_plate.png",
    "crop_sides_row.png",
    "crop_while_wait.png",
]:
    p = os.path.join(out_dir, tmp)
    if os.path.exists(p):
        os.remove(p)

print("All cutouts spotless and temp inspection crops removed!")
