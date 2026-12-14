#!/usr/bin/env python3
"""
make-icons.py — generate every icon artifact for Color Manor from the
uploaded 1024x1024 artwork (upload/color_manor_app_icon_1024.png):

  Web / PWA (transparent corners where the black backdrop shows):
    src/app/favicon.ico          16+32+48 multi-size ico
    src/app/icon.png             512
    src/app/apple-icon.png       180
    public/icon-192.png          192
    public/icon-512.png          512
    public/icon-maskable-512.png 512 (art scaled ~78% on cream bg)
    download/color-manor-bazaar-icon-512.png  (CafeBazaar listing)

  Android launcher icons (legacy rounded + adaptive):
    android/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png
    android/res/mipmap-*/ic_launcher_round.png (circle crop)
    android/res/drawable-xxxhdpi/ic_launcher_fg.png (432 adaptive fg)
    android/res/mipmap-anydpi-v26/ic_launcher.xml
    android/res/mipmap-anydpi-v26/ic_launcher_round.xml
"""
import os
from PIL import Image, ImageDraw, ImageOps

SRC = "upload/color_manor_app_icon_1024.png"
os.makedirs("src/app", exist_ok=True)
os.makedirs("public", exist_ok=True)

img = Image.open(SRC).convert("RGBA")
print("source:", img.size, img.mode)

# ---------------------------------------------------------------- helpers
def alpha_corners(im: Image.Image) -> Image.Image:
    """Make the black backdrop outside the gold rounded frame transparent.

    Flood-fills from the four corners over dark, low-saturation pixels."""
    from collections import deque
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()

    def is_backdrop(x, y):
        r, g, b, a = px[x, y]
        # near-black AND not strongly colored (gold frame is saturated)
        return a > 0 and r < 60 and g < 60 and b < 60

    seen = [[False] * h for _ in range(w)]
    q = deque()
    for cx, cy in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        if is_backdrop(cx, cy):
            q.append((cx, cy)); seen[cx][cy] = True
    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x+1,y),(x-1,y),(x,y+1),(x,y-1)):
            if 0 <= nx < w and 0 <= ny < h and not seen[nx][ny] and is_backdrop(nx, ny):
                seen[nx][ny] = True; q.append((nx, ny))
    return im

def rounded(im: Image.Image, radius_ratio=0.24) -> Image.Image:
    """Round-corner mask (legacy Android launcher look)."""
    w, h = im.size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle([0, 0, w - 1, h - 1], radius=int(w * radius_ratio), fill=255)
    out = im.copy()
    out.putalpha(mask)
    return out

def circle(im: Image.Image) -> Image.Image:
    w, h = im.size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    d.ellipse([0, 0, w - 1, h - 1], fill=255)
    out = im.copy()
    out.putalpha(mask)
    return out

trans = alpha_corners(img)
print("transparent corners done")

def save(im, path, **kw):
    im.save(path, **kw)
    print("wrote", path, im.size)

# ---------------------------------------------------------------- web/PWA
ico_sizes = [(16, 16), (32, 32), (48, 48)]
small = trans.resize((256, 256), Image.LANCZOS)
small.save("src/app/favicon.ico", sizes=ico_sizes)
save(trans.resize((512, 512), Image.LANCZOS), "src/app/icon.png")
save(img.resize((180, 180), Image.LANCZOS), "src/app/apple-icon.png")
save(trans.resize((192, 192), Image.LANCZOS), "public/icon-192.png")
save(trans.resize((512, 512), Image.LANCZOS), "public/icon-512.png")
save(trans.resize((512, 512), Image.LANCZOS), "download/color-manor-bazaar-icon-512.png")

# maskable: art at ~78% centered on the app cream color
MASK = (512, 512)
canvas = Image.new("RGBA", MASK, (250, 231, 200, 255))
art = trans.resize((400, 400), Image.LANCZOS)
canvas.alpha_composite(art, ((512 - 400) // 2, (512 - 400) // 2))
save(canvas, "public/icon-maskable-512.png")

# ---------------------------------------------------------------- android
dens = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
for d, size in dens.items():
    os.makedirs(f"android/res/mipmap-{d}", exist_ok=True)
    save(rounded(img.resize((size, size), Image.LANCZOS)), f"android/res/mipmap-{d}/ic_launcher.png")
    save(circle(img.resize((size, size), Image.LANCZOS)), f"android/res/mipmap-{d}/ic_launcher_round.png")

os.makedirs("android/res/drawable-xxxhdpi", exist_ok=True)
save(img.resize((432, 432), Image.LANCZOS), "android/res/drawable-xxxhdpi/ic_launcher_fg.png")

os.makedirs("android/res/mipmap-anydpi-v26", exist_ok=True)
adaptive = (
    '<?xml version="1.0" encoding="utf-8"?>\n'
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
    '    <background android:drawable="@color/ic_launcher_background"/>\n'
    '    <foreground android:drawable="@drawable/ic_launcher_fg"/>\n'
    "</adaptive-icon>\n"
)
for name in ("ic_launcher.xml", "ic_launcher_round.xml"):
    with open(f"android/res/mipmap-anydpi-v26/{name}", "w") as f:
        f.write(adaptive)
print("wrote adaptive icon xml x2")

os.makedirs("android/res/values", exist_ok=True)
with open("android/res/values/colors.xml", "w") as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
            '    <color name="ic_launcher_background">#000000</color>\n'
            "</resources>\n")
with open("android/res/values/styles.xml", "w") as f:
    f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n'
            '    <style name="AppTheme" parent="android:Theme.Material.Light.NoActionBar">\n'
            '        <item name="android:windowBackground">@color/app_splash</item>\n'
            '        <item name="android:statusBarColor">@color/app_splash</item>\n'
            '        <item name="android:navigationBarColor">@color/app_splash</item>\n'
            '    </style>\n'
            '    <color name="app_splash">#FAE7C8</color>\n'
            "</resources>\n")
print("wrote colors.xml + styles.xml")
print("ALL ICONS DONE")
