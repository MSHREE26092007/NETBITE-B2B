import os
import math
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
import imageio.v3 as iio

out_dir = r"E:\b2b\bondabites"
base_cook_path = os.path.join(out_dir, "cook-frame.jpg")

# Open base cook frame
cook_img = Image.open(base_cook_path).convert("RGB")
w, h = cook_img.size
print(f"Base cook image size: {w}x{h}")

# Target 16:9 aspect ratio, 854x480 or 960x540
target_w = 960
target_h = 540

# Resize/crop to fill target 16:9 without any black bars
# If w/h is different, center crop
aspect = target_w / target_h
img_aspect = w / h
if img_aspect > aspect:
    # Crop width
    new_w = int(h * aspect)
    offset = (w - new_w) // 2
    cropped = cook_img.crop((offset, 0, offset + new_w, h))
else:
    # Crop height
    new_h = int(w / aspect)
    offset = (h - new_h) // 2
    cropped = cook_img.crop((0, offset, w, offset + new_h))

base_frame = cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)
base_arr = np.array(base_frame, dtype=np.float32)

# Generate 8 seconds @ 24 fps = 192 frames
fps = 24
total_frames = 8 * fps  # 192 frames

# Define areas:
# Lantern is at top-left: x roughly 150 to 300, y roughly 80 to 250
# Kadai / oil is at bottom-center: x roughly 250 to 550, y roughly 350 to 500
# Steam rises from kadai: x 250 to 550, y 150 to 380
# Ladle & bonda: x 320 to 450, y 320 to 440

frames = []
for f in range(total_frames):
    t = f / float(total_frames)  # 0.0 to 1.0 (for seamless loop)
    angle = 2.0 * math.pi * t
    
    # 1. Subtle camera breathing (zoom / pan)
    # Using small sinusoidal scale 1.0 to 1.015
    zoom = 1.0 + 0.012 * (0.5 + 0.5 * math.sin(angle))
    
    # 2. Lantern flicker: combined harmonics that loop perfectly
    flicker = 1.0 + 0.08 * math.sin(angle * 3) + 0.05 * math.cos(angle * 7)
    
    # Copy base frame
    frame_arr = base_arr.copy()
    
    # Apply lantern warm glow to upper left
    yy, xx = np.mgrid[0:target_h, 0:target_w]
    lamp_dist = np.sqrt(((xx - 220) / 180.0)**2 + ((yy - 160) / 120.0)**2)
    lamp_mask = np.clip(1.0 - lamp_dist, 0.0, 1.0)[:, :, np.newaxis]
    frame_arr = frame_arr + (lamp_mask * (flicker - 1.0) * 80.0 * np.array([1.2, 0.9, 0.4]))
    
    # 3. Kadai oil bubbles / sizzle ripple
    # Add subtle dynamic bubbling noise in the oil zone
    oil_mask = (xx >= 260) & (xx <= 520) & (yy >= 380) & (yy <= 500)
    bubble_phase = np.sin(angle * 8 + xx * 0.15 + yy * 0.2)
    bubble_intensity = np.where(oil_mask, np.clip(bubble_phase, -0.3, 0.6) * 18.0, 0.0)[:, :, np.newaxis]
    frame_arr[:, :, :3] += bubble_intensity * np.array([1.2, 1.0, 0.3])
    
    # 4. Rising steam: translucent animated vertical waves
    steam_y = (yy - 260) / 140.0
    steam_x = (xx - 360) / 110.0
    steam_dist = np.sqrt(steam_x**2 + steam_y**2)
    steam_mask = np.clip(1.0 - steam_dist, 0.0, 1.0)
    
    # Animated vertical wave phase
    wave = np.sin(angle * 2 - yy * 0.04) * np.cos(angle * 4 + xx * 0.03)
    steam_bright = np.clip(steam_mask * wave * 22.0, 0.0, 30.0)[:, :, np.newaxis]
    frame_arr[:, :, :3] += steam_bright * np.array([1.0, 0.95, 0.9])
    
    # 5. Gentle vertical ladle dip/lift motion (sinusoidal)
    dip = int(4.0 * math.sin(angle))
    if dip != 0:
        # Subtle ladle region shift
        ladle_region = frame_arr[320:440, 300:460].copy()
        if dip > 0:
            frame_arr[320+dip:440, 300:460] = ladle_region[:440-320-dip]
        else:
            frame_arr[320:440+dip, 300:460] = ladle_region[-dip:]
            
    # Clip and convert to uint8
    final_frame = np.clip(frame_arr, 0, 255).astype(np.uint8)
    frames.append(final_frame)

out_video_path = os.path.join(out_dir, "cook.mp4")
print(f"Writing {total_frames} frames to {out_video_path}...")
iio.imwrite(out_video_path, frames, fps=fps, codec="libx264")
print("Successfully generated cook.mp4!")
