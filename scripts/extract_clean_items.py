import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

out_dir = r"E:\b2b\bondabites"
s1 = Image.open(os.path.join(out_dir, "screen1.png")).convert("RGB")
s2 = Image.open(os.path.join(out_dir, "screen2.png")).convert("RGB")
s3 = Image.open(os.path.join(out_dir, "screen3.png")).convert("RGB")

s1_arr = np.array(s1)
s2_arr = np.array(s2)
s3_arr = np.array(s3)

def find_x_spans(arr, y1, y2, thresh=40, min_width=40):
    sub = arr[y1:y2]
    col_bright = (sub.max(axis=2) > thresh).sum(axis=0)
    active = col_bright > 8
    spans = []
    in_span = False
    start = 0
    for x in range(len(active)):
        if active[x] and not in_span:
            in_span = True
            start = x
        elif not active[x] and in_span:
            in_span = False
            if x - start >= min_width:
                spans.append((start, x))
    if in_span and len(active) - start >= min_width:
        spans.append((start, len(active)))
    return spans

def find_y_span(arr, x1, x2, y1, y2, thresh=40):
    sub = arr[y1:y2, x1:x2]
    row_bright = (sub.max(axis=2) > thresh).sum(axis=1)
    idx = np.where(row_bright > 8)[0]
    if len(idx) == 0:
        return y1, y2
    return y1 + int(idx[0]), y1 + int(idx[-1])

# Inspect exact spans inside s1 ingredients row (y=900..1080)
# First let's filter out the phone bezel on left (<75) and right (>865)
print("s1 ing spans (y=905..1060):", find_x_spans(s1_arr[:, 70:870], 905, 1060))
print("s1 addon spans (y=1245..1400):", find_x_spans(s1_arr[:, 70:870], 1245, 1400))
print("s2 side spans (y=600..770):", find_x_spans(s2_arr[:, 70:870], 600, 770))
print("s3 wait spans (y=1255..1405):", find_x_spans(s3_arr[:, 70:870], 1255, 1405))

# Also let's inspect exact y span of each item in s1 ing row
for i, (sx, ex) in enumerate(find_x_spans(s1_arr[:, 70:870], 905, 1060)):
    ax1, ax2 = sx + 70, ex + 70
    ay1, ay2 = find_y_span(s1_arr, ax1, ax2, 905, 1060)
    print(f"  s1 ing {i}: x={ax1}..{ax2} (w={ax2-ax1}), y={ay1}..{ay2} (h={ay2-ay1}), center=({(ax1+ax2)//2}, {(ay1+ay2)//2})")

for i, (sx, ex) in enumerate(find_x_spans(s1_arr[:, 70:870], 1245, 1400)):
    ax1, ax2 = sx + 70, ex + 70
    ay1, ay2 = find_y_span(s1_arr, ax1, ax2, 1245, 1400)
    print(f"  s1 addon {i}: x={ax1}..{ax2} (w={ax2-ax1}), y={ay1}..{ay2} (h={ay2-ay1}), center=({(ax1+ax2)//2}, {(ay1+ay2)//2})")

for i, (sx, ex) in enumerate(find_x_spans(s2_arr[:, 70:870], 600, 770)):
    ax1, ax2 = sx + 70, ex + 70
    ay1, ay2 = find_y_span(s2_arr, ax1, ax2, 600, 770)
    print(f"  s2 side {i}: x={ax1}..{ax2} (w={ax2-ax1}), y={ay1}..{ay2} (h={ay2-ay1}), center=({(ax1+ax2)//2}, {(ay1+ay2)//2})")

for i, (sx, ex) in enumerate(find_x_spans(s3_arr[:, 70:870], 1255, 1405)):
    ax1, ax2 = sx + 70, ex + 70
    ay1, ay2 = find_y_span(s3_arr, ax1, ax2, 1255, 1405)
    print(f"  s3 wait {i}: x={ax1}..{ax2} (w={ax2-ax1}), y={ay1}..{ay2} (h={ay2-ay1}), center=({(ax1+ax2)//2}, {(ay1+ay2)//2})")
