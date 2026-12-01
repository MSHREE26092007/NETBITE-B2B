import os
from PIL import Image, ImageFilter
import numpy as np

bondabites_dir = r"E:\b2b\bondabites"

def remove_black_bg(pil_img, threshold=15, feather=8):
    """Cleanly converts black background to transparent with anti-aliasing."""
    img = pil_img.convert("RGBA")
    arr = np.array(img, dtype=np.float32)
    # Brightness metric
    rgb = arr[:, :, :3]
    brightness = np.max(rgb, axis=2)
    
    # Alpha mask calculation
    # Below threshold -> alpha = 0
    # Between threshold and threshold+feather -> linear ramp
    # Above threshold+feather -> alpha = 255
    alpha = np.clip((brightness - threshold) / float(feather), 0.0, 1.0) * 255.0
    arr[:, :, 3] = alpha
    
    # Save back to PIL
    result = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
    # Crop to non-transparent bounding box
    bbox = result.getbbox()
    if bbox:
        result = result.crop(bbox)
    return result

# 1. Process snack-sheet.png
snack_sheet = Image.open(os.path.join(bondabites_dir, "snack-sheet.png"))
sw, sh = snack_sheet.size
raw_half = snack_sheet.crop((0, 0, int(sw * 0.48), sh))
fried_half = snack_sheet.crop((int(sw * 0.48), 0, sw, sh))

raw_bonda_trans = remove_black_bg(raw_half, threshold=12, feather=10)
fried_bonda_trans = remove_black_bg(fried_half, threshold=12, feather=10)

raw_bonda_trans.save(os.path.join(bondabites_dir, "raw-bonda.png"))
fried_bonda_trans.save(os.path.join(bondabites_dir, "fried-bonda.png"))
print("Saved raw-bonda.png:", raw_bonda_trans.size)
print("Saved fried-bonda.png:", fried_bonda_trans.size)

# 2. Process plate-empty.png
plate = Image.open(os.path.join(bondabites_dir, "plate-empty.png"))
plate_trans = remove_black_bg(plate, threshold=10, feather=8)
plate_trans.save(os.path.join(bondabites_dir, "plate-empty-trans.png"))
print("Saved plate-empty-trans.png:", plate_trans.size)

# 3. Process sides-sheet.png
sides_sheet = Image.open(os.path.join(bondabites_dir, "sides-sheet.png"))
ssw, ssh = sides_sheet.size
murukku_half = sides_sheet.crop((0, 0, int(ssw * 0.5), ssh))
poli_half = sides_sheet.crop((int(ssw * 0.5), 0, ssw, ssh))

murukku_trans = remove_black_bg(murukku_half, threshold=12, feather=10)
poli_trans = remove_black_bg(poli_half, threshold=12, feather=10)

murukku_trans.save(os.path.join(bondabites_dir, "murukku.png"))
poli_trans.save(os.path.join(bondabites_dir, "sweet-poli.png"))
print("Saved murukku.png:", murukku_trans.size)
print("Saved sweet-poli.png:", poli_trans.size)
