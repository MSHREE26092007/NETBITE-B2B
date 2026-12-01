from PIL import Image, ImageDraw, ImageFilter
import numpy as np

s1 = Image.open(r"E:\b2b\bondabites\screen1.png")
s2 = Image.open(r"E:\b2b\bondabites\screen2.png")
s3 = Image.open(r"E:\b2b\bondabites\screen3.png")

out_dir = r"E:\b2b\bondabites"

# 1. From screen1: Medu vadai on plate, Bajji on plate, Chutney on plate
# Plate area: y from 350 to 800, x from 50 to 890
# Vadai on left: x ~ 80 to 360, y ~ 450 to 720
# Bajji on top: x ~ 180 to 450, y ~ 360 to 550
# Chutney on right: x ~ 480 to 760, y ~ 420 to 680

# 2. From screen3:
# While you wait section has 3 items:
# Masala Tea, Filter Coffee, Extra Bonda
# In screen3 (941x1672):
# y roughly 1000 to 1400.
# Card 1: Masala Tea
# Card 2: Filter Coffee
# Card 3: Extra Bonda

# Let's inspect the while you wait section in screen3:
w3, h3 = s3.size
while_wait = s3.crop((0, int(h3 * 0.65), w3, int(h3 * 0.90)))
while_wait.save(f"{out_dir}/crop_while_wait.png")

# Also the chef area in screen3:
chef_crop = s3.crop((0, int(h3 * 0.08), w3, int(h3 * 0.38)))
chef_crop.save(f"{out_dir}/crop_chef.png")

# Also the cards in screen2 (Add a side?):
w2, h2 = s2.size
sides_row = s2.crop((0, int(h2 * 0.22), w2, int(h2 * 0.52)))
sides_row.save(f"{out_dir}/crop_sides_row.png")

print("Saved inspection crops for screen2 and screen3!")
