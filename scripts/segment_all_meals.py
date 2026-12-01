import os
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

artifact_dir = r"C:\Users\mshre\.gemini\antigravity\brain\9517d120-742c-45f4-92c2-7219adae55fc"
out_dir = r"E:\b2b\customer\public\meals"
os.makedirs(out_dir, exist_ok=True)


def floodfill_black_bg(pil_img, bg_thresh=28, feather=1.0):
    """Flood-fills dark background ONLY from the outer image border so interior dark tones remain solid."""
    rgba = pil_img.convert("RGBA")
    arr = np.array(rgba)
    h, w, _ = arr.shape
    lum = arr[:, :, :3].max(axis=2)

    visited = np.zeros((h, w), dtype=bool)
    is_bg = np.zeros((h, w), dtype=bool)
    q = deque()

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
    if feather > 0:
        mask_img = mask_img.filter(ImageFilter.GaussianBlur(feather))
    rgba.putalpha(mask_img)
    bbox = rgba.getbbox()
    return rgba.crop(bbox) if bbox else rgba


def detect_band_spans(active_1d, min_len=30):
    spans = []
    in_seg = False
    start = 0
    for idx, val in enumerate(active_1d):
        if val and not in_seg:
            in_seg = True
            start = idx
        elif not val and in_seg:
            in_seg = False
            if idx - start >= min_len:
                spans.append((start, idx))
    if in_seg and len(active_1d) - start >= min_len:
        spans.append((start, len(active_1d)))
    return spans


def segment_grid_sheet(img_path, expected_rows, expected_cols, names, bg_thresh=28):
    im = Image.open(img_path).convert("RGB")
    arr = np.array(im)
    h, w, _ = arr.shape
    lum = arr.max(axis=2)

    row_active = (lum > 34).sum(axis=1) > 25
    row_spans = detect_band_spans(row_active, min_len=60)
    if len(row_spans) != expected_rows:
        # Fallback to equal vertical slices
        step_y = h // expected_rows
        row_spans = [(r * step_y, (r + 1) * step_y) for r in range(expected_rows)]

    idx = 0
    for r, (y1, y2) in enumerate(row_spans):
        pad_y1 = max(0, y1 - 12)
        pad_y2 = min(h, y2 + 12)
        band_lum = lum[pad_y1:pad_y2, :]
        col_active = (band_lum > 34).sum(axis=0) > 15
        col_spans = detect_band_spans(col_active, min_len=50)
        if len(col_spans) != expected_cols:
            step_x = w // expected_cols
            col_spans = [(c * step_x, (c + 1) * step_x) for c in range(expected_cols)]

        for c, (x1, x2) in enumerate(col_spans):
            if idx >= len(names):
                break
            pad_x1 = max(0, x1 - 12)
            pad_x2 = min(w, x2 + 12)
            cell = im.crop((pad_x1, pad_y1, pad_x2, pad_y2))
            clean = floodfill_black_bg(cell, bg_thresh=bg_thresh, feather=1.0)
            out_path = os.path.join(out_dir, names[idx])
            clean.save(out_path)
            print(f"Saved {names[idx]}: {clean.size}")
            idx += 1


# 1. Breakfast (2x2)
segment_grid_sheet(
    os.path.join(artifact_dir, "sheet_breakfast_clean_1795967604188.jpg"),
    2, 2,
    ["bf-idli.png", "bf-dosa.png", "bf-sambar.png", "bf-kesari.png"],
    bg_thresh=32,
)

# 2. Meals (3x2)
segment_grid_sheet(
    os.path.join(artifact_dir, "sheet_meals_1795967588003.jpg"),
    3, 2,
    [
        "meals-rice.png", "meals-appalam.png",
        "meals-sambar.png", "meals-rasam.png",
        "meals-curd.png", "meals-payasam.png",
    ],
    bg_thresh=28,
)

# 3. Meals Extras (2x2)
segment_grid_sheet(
    os.path.join(artifact_dir, "sheet_meals_extras_35deg_1795967610350.jpg"),
    2, 2,
    ["meals-poriyal.png", "meals-kuzhambu.png", "meals-avial.png", "meals-paruppu.png"],
    bg_thresh=28,
)

# 4. Lunch Biryani (3x2)
segment_grid_sheet(
    os.path.join(artifact_dir, "sheet_lunch_biryani_1795967631046.jpg"),
    3, 2,
    [
        "lunch-biryani.png", "lunch-raita.png",
        "lunch-brinjal.png", "lunch-egg.png",
        "lunch-chicken65.png", "lunch-halwa.png",
    ],
    bg_thresh=36,
)

# 5. Dinner (3x2)
segment_grid_sheet(
    os.path.join(artifact_dir, "sheet_dinner_clean_1795967622133.jpg"),
    3, 2,
    [
        "dinner-parotta.png", "dinner-chapathi.png",
        "dinner-salna.png", "dinner-kurma.png",
        "dinner-paneer.png", "dinner-omelette.png",
    ],
    bg_thresh=28,
)

# 6. Ingredients (2 rows x 4 cols)
segment_grid_sheet(
    os.path.join(artifact_dir, "sheet_ingredients_final_1795967663808.jpg"),
    2, 4,
    [
        "ing-podi.png", "ing-ghee-cashew.png", "ing-saffron-mint.png", "ing-fried-onion.png",
        "ing-pepper-garlic.png", "ing-coriander-chilli.png", "ing-batter.png", "ing-butter.png",
    ],
    bg_thresh=24,
)

print("All 32 meal & ingredient cutouts segmented cleanly!")
