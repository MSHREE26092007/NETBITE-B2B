from PIL import Image

s3 = Image.open(r"E:\b2b\bondabites\screen3.png")
s2 = Image.open(r"E:\b2b\bondabites\screen2.png")
out_dir = r"E:\b2b\bondabites"

# In screen3 (941x1672):
# The "While you wait" cards:
# Cards are at y: ~1100 to 1350
# Masala tea: x around 70 to 330, y around 1130 to 1270
# Filter coffee: x around 340 to 600, y around 1130 to 1270
# Extra bonda: x around 610 to 870, y around 1130 to 1270

# In screen2 (941x1671):
# "Add a side?" cards:
# Medu Vadai card: x around 60 to 360, y around 440 to 680
# Bajji card: x around 370 to 670, y around 440 to 680
# Masala tea card: x around 680 to 940, y around 440 to 680

# Let's crop the actual food thumbnails from screen3:
tea_img = s3.crop((85, 1130, 245, 1280))
tea_img.save(f"{out_dir}/side-tea.png")

coffee_img = s3.crop((360, 1130, 520, 1280))
coffee_img.save(f"{out_dir}/side-coffee.png")

extra_bonda_img = s3.crop((635, 1130, 795, 1280))
extra_bonda_img.save(f"{out_dir}/side-bonda.png")

# From screen2:
vadai_side = s2.crop((80, 480, 260, 620))
vadai_side.save(f"{out_dir}/side-vadai.png")

bajji_side = s2.crop((390, 480, 570, 620))
bajji_side.save(f"{out_dir}/side-bajji.png")

# Also the cart bonda preview thumbnail from screen2:
# In screen2, "My BondaBites - Medium" has an image on the left at y ~ 270 to 380, x ~ 50 to 220
cart_bonda_thumb = s2.crop((55, 275, 230, 420))
cart_bonda_thumb.save(f"{out_dir}/cart-bonda-preview.png")

print("Saved all side and cart thumbnails!")
