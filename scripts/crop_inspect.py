from PIL import Image

s1 = Image.open(r"E:\b2b\bondabites\screen1.png")
w, h = s1.size
print("Screen 1 size:", w, h)

# In screen 1:
# The screen has:
# Header: 0 to ~250
# Plate: ~250 to ~850
# Hint: ~850 to ~920
# "Your Bonda Ingredients": ~920
# 4 buttons row: ~950 to ~1160
# "Vadai, Bajji & Chutney": ~1160 to ~1220
# 5 buttons row: ~1220 to ~1450
# Bottom button: ~1450 to ~1650

# Let's save a crop of the ingredients row and add-ons row to verify coordinates:
ing_row = s1.crop((0, int(h * 0.55), w, int(h * 0.70)))
ing_row.save(r"E:\b2b\bondabites\crop_ing_row.png")

addon_row = s1.crop((0, int(h * 0.70), w, int(h * 0.88)))
addon_row.save(r"E:\b2b\bondabites\crop_addon_row.png")

plate_crop = s1.crop((0, int(h * 0.16), w, int(h * 0.54)))
plate_crop.save(r"E:\b2b\bondabites\crop_plate.png")

print("Saved inspection crops!")
