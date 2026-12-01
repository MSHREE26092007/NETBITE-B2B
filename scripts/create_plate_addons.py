from PIL import Image, ImageDraw, ImageFilter
import numpy as np
import os

out_dir = r"E:\b2b\bondabites"
s1 = Image.open(os.path.join(out_dir, "screen1.png"))

# In screen1, the plate has:
# Medu Vadai on the left:
# Let's crop vadai from plate:
# x: 80 to 250, y: 440 to 600
vadai_plate = s1.crop((85, 450, 245, 600))

# To make it cleanly transparent from the banana leaf background:
# We can use circular/oval soft feathered mask or color distance
def make_oval_transparent(img, feather=15):
    img = img.convert("RGBA")
    w, h = img.size
    mask = Image.new('L', (w, h), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse((feather, feather, w - feather, h - feather), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(feather / 2))
    img.putalpha(mask)
    return img

vadai_plate_trans = make_oval_transparent(vadai_plate)
vadai_plate_trans.save(os.path.join(out_dir, "plate-vadai.png"))

# Bajji on top of plate: x: 190 to 350, y: 390 to 480
# Or we can also use the bajji from addon-bajji / side-bajji:
# side-bajji is a clean cutout!
# Let's inspect side-bajji:
bajji = Image.open(os.path.join(out_dir, "side-bajji.png"))
bajji_trans = make_oval_transparent(bajji)
bajji_trans.save(os.path.join(out_dir, "plate-bajji.png"))

# Chutney bowls:
# We already have addon-chutney-coconut.png, addon-chutney-mint.png, addon-chutney-tomato.png!
# They are clean circular steel bowls!
# Let's copy them to plate-chutney-coconut.png, etc.
for c_name in ["coconut", "mint", "tomato"]:
    c_img = Image.open(os.path.join(out_dir, f"addon-chutney-{c_name}.png"))
    c_img.save(os.path.join(out_dir, f"plate-chutney-{c_name}.png"))

print("Created plate add-on items!")
