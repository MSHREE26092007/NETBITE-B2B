from PIL import Image
import numpy as np

s1 = np.array(Image.open(r"E:\b2b\bondabites\screen1.png"))
s2 = np.array(Image.open(r"E:\b2b\bondabites\screen2.png"))
s3 = np.array(Image.open(r"E:\b2b\bondabites\screen3.png"))

print("s1:", s1.shape, "s2:", s2.shape, "s3:", s3.shape)

# Find orange rings / circle centers in s1 ingredients row (y: 800..1150)
def find_circles(arr, y1, y2, min_x=40, max_x=900):
    sub = arr[y1:y2, min_x:max_x]
    # Orange pixels (R>180, G<140, B<60) or ring pixels (bright grey/orange)
    bright = (sub.max(axis=2) > 90)
    # Find row projection
    row_sum = bright.sum(axis=1)
    # Find col projection inside active y range
    active_y = np.where(row_sum > 100)[0]
    if len(active_y) == 0:
        return None
    ry1 = y1 + int(active_y[0])
    ry2 = y1 + int(active_y[-1])
    print(f"Active y in [{y1},{y2}]: {ry1}..{ry2}")
    # Orange circles have R>200, G between 70 and 130, B<50
    orange = (sub[:, :, 0] > 190) & (sub[:, :, 1] > 60) & (sub[:, :, 1] < 140) & (sub[:, :, 2] < 50)
    col_o = orange.sum(axis=0)
    print("Orange col peaks:", np.where(col_o > 10)[0][:10] + min_x)

# Let's inspect horizontal slices across s1, s2, s3 to locate exact bounding boxes
for name, arr in [("s1", s1), ("s2", s2), ("s3", s3)]:
    h, w, _ = arr.shape
    bright_rows = (arr.max(axis=2) > 45).sum(axis=1)
    print(f"\n{name} row profile (step 40px):")
    for y in range(0, h, 40):
        chunk = bright_rows[y:y+40].mean()
        print(f"  y={y:4d}..{y+40:4d}: avg_bright_cols={chunk:5.1f}")
