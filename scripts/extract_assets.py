import fitz  # PyMuPDF
from PIL import Image
import io
import os

pdf_path = r'C:\Users\mshre\.gemini\antigravity\brain\9517d120-742c-45f4-92c2-7219adae55fc\.user_uploaded\media_1795947237414_ce88cb9e.pdf'
doc = fitz.open(pdf_path)

output_dir = r'E:\b2b\extracted_pdf'
os.makedirs(output_dir, exist_ok=True)

print(f"Total Pages: {len(doc)}")

# 1. Render all pages as high-resolution images
for page_num in range(len(doc)):
    page = doc[page_num]
    pix = page.get_pixmap(dpi=200)
    page_img_path = os.path.join(output_dir, f"page_{page_num+1}.png")
    pix.save(page_img_path)
    print(f"Saved {page_img_path} ({pix.width}x{pix.height})")

# 2. Extract embedded images
for page_num in range(len(doc)):
    page = doc[page_num]
    image_list = page.get_images(full=True)
    print(f"Page {page_num+1} has {len(image_list)} embedded images")
    for img_index, img_info in enumerate(image_list):
        xref = img_info[0]
        base_image = doc.extract_image(xref)
        image_bytes = base_image["image"]
        image_ext = base_image["ext"]
        w = base_image["width"]
        h = base_image["height"]
        img_name = f"page_{page_num+1}_img_{img_index}_xref_{xref}_{w}x{h}.{image_ext}"
        out_path = os.path.join(output_dir, img_name)
        with open(out_path, "wb") as f:
            f.write(image_bytes)
        print(f"  Extracted: {img_name}")
