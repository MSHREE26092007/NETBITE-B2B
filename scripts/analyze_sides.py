from PIL import Image
import numpy as np

sides = Image.open(r"E:\b2b\bondabites\sides-sheet.png")
w, h = sides.size
print(f"sides-sheet: {w}x{h}")

# Let's check non-black columns across the image
arr = np.array(sides)
brightness = arr.max(axis=2) # max of RGB channels
col_active = (brightness > 20).sum(axis=0)
row_active = (brightness > 20).sum(axis=1)

print("Active cols min/max:", np.where(col_active > 0)[0][[0, -1]])
print("Active rows min/max:", np.where(row_active > 0)[0][[0, -1]])

# Let's find segments/regions along the x-axis
in_item = False
regions = []
start = 0
for x in range(w):
    if col_active[x] > 50 and not in_item:
        in_item = True
        start = x
    elif col_active[x] <= 50 and in_item:
        in_item = False
        regions.append((start, x))
if in_item:
    regions.append((start, w))

print("Detected item regions along X axis:", regions)
