import os
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

artifact_path = r"C:\Users\mshre\.gemini\antigravity\brain\9517d120-742c-45f4-92c2-7219adae55fc\south_indian_nonveg_sprite_sheet_1795971774763.jpg"
out_dir = r"E:\b2b\customer\public\meals"
os.makedirs(out_dir, exist_ok=True)


def floodfill_black_bg(pil_img, bg_thresh=26, feather=1.0):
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


im = Image.open(artifact_path).convert("RGB")
w, h = im.size
mx, my = w // 2, h // 2
pad = 16  # avoid the 1px grey divider crosshairs at mx/my

quads = [
    ("nv-fish-fry.png", (0, 0, mx - pad, my - pad), 26),
    ("nv-mutton-chukka.png", (mx + pad, 0, w, my - pad), 22),
    ("nv-kari-dosa.png", (0, my + pad, mx - pad, h), 28),
    ("nv-chicken-bonda.png", (mx + pad, my + pad, w, h), 26),
]

for fname, box, thresh in quads:
    cell = im.crop(box)
    clean = floodfill_black_bg(cell, bg_thresh=thresh, feather=1.0)
    clean.save(os.path.join(out_dir, fname))
    print(f"Saved {fname}: {clean.size}")

# Build a matching wooden bowl icon of Chicken Keema / Mutton Chukka (ing-keema.png)
# Reuse the exact wooden bowl template from ing-podi.png, filling the inner circle with nv-mutton-chukka texture!
bowl = Image.open(os.path.join(out_dir, "ing-podi.png")).convert("RGBA")
bw, bh = bowl.size
chukka = Image.open(os.path.join(out_dir, "nv-mutton-chukka.png")).convert("RGBA")
inner_d = int(min(bw, bh) * 0.78)
chukka_resized = chukka.resize((inner_d, inner_d), Image.Resampling.LANCZOS)

mask = Image.new("L", (bw, bh), 0)
draw = ImageDraw.Draw(mask)
m_pad = int(min(bw, bh) * 0.11)
draw.ellipse((m_pad, m_pad, bw - m_pad, bh - m_pad), fill=255)
mask = mask.filter(ImageFilter.GaussianBlur(2))

fill_layer = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
fill_layer.paste(chukka_resized, ((bw - inner_d) // 2, (bh - inner_d) // 2), chukka_resized)

bowl_arr = np.array(bowl)
fill_arr = np.array(fill_layer)
mask_arr = np.array(mask) / 255.0
# Blend fill inside the bowl rim where fill has alpha > 0
blend = (mask_arr * (fill_arr[:, :, 3] / 255.0))[:, :, np.newaxis]
out_rgb = bowl_arr[:, :, :3] * (1.0 - blend) + fill_arr[:, :, :3] * blend
bowl_arr[:, :, :3] = np.clip(out_rgb, 0, 255).astype(np.uint8)
keema_bowl = Image.fromarray(bowl_arr, mode="RGBA")
keema_bowl.save(os.path.join(out_dir, "ing-keema.png"))
print(f"Saved ing-keema.png: {keema_bowl.size}")
