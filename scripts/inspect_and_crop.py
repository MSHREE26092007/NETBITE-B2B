import os
import shutil
from PIL import Image

ext_dir = r"E:\b2b\extracted_pdf"
out_dir = r"E:\b2b\bondabites"
os.makedirs(out_dir, exist_ok=True)

# 1. Copy UI screens
shutil.copyfile(os.path.join(ext_dir, "page_1_img_0_xref_22_941x1672.jpeg"), os.path.join(out_dir, "screen1.png"))
shutil.copyfile(os.path.join(ext_dir, "page_1_img_1_xref_28_941x1671.jpeg"), os.path.join(out_dir, "screen2.png"))
shutil.copyfile(os.path.join(ext_dir, "page_1_img_2_xref_33_941x1672.jpeg"), os.path.join(out_dir, "screen3.png"))

# 2. Copy base sheets
shutil.copyfile(os.path.join(ext_dir, "page_4_img_0_xref_95_1672x941.jpeg"), os.path.join(out_dir, "snack-sheet.png"))
shutil.copyfile(os.path.join(ext_dir, "page_4_img_1_xref_97_790x470.jpeg"), os.path.join(out_dir, "plate-empty.png"))
shutil.copyfile(os.path.join(ext_dir, "page_4_img_2_xref_98_1672x941.jpeg"), os.path.join(out_dir, "sides-sheet.png"))

# Also copy cook image
cook_src = os.path.join(ext_dir, "page_5_img_0_xref_107_960x472.jpeg")
if os.path.exists(cook_src):
    shutil.copyfile(cook_src, os.path.join(out_dir, "cook-frame.jpg"))

print("Base assets copied to", out_dir)
