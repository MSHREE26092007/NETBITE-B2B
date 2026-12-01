from PIL import Image
import os

out_dir = r"E:\b2b\bondabites"

for fname in ["snack-sheet.png", "plate-empty.png", "sides-sheet.png"]:
    im = Image.open(os.path.join(out_dir, fname))
    print(f"{fname}: size={im.size}, mode={im.mode}")

# Let's inspect snack-sheet.png
snack = Image.open(os.path.join(out_dir, "snack-sheet.png"))
w, h = snack.size
print(f"snack-sheet w={w}, h={h}")

# The prompt and PDF say:
# snack-sheet.png:
# Food photo on pure black, 16:9. Left: one raw SNACK dough with onion and chilli pieces. Right: the same SNACK fried golden. No plate, no text.
# Let's crop left half (raw) and right half (fried)
raw_bonda = snack.crop((0, 0, w // 2, h))
fried_bonda = snack.crop((w // 2, 0, w, h))

print("Raw Bonda bbox candidate:", raw_bonda.getbbox())
print("Fried Bonda bbox candidate:", fried_bonda.getbbox())
