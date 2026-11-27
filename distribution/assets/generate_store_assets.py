#!/usr/bin/env python3
"""
STAUNT Store Graphical Assets Generator
Generates high-resolution graphical assets for multi-platform distribution:
  - icon_512x512.png (Google Play Store, Indus, Galaxy, Xiaomi, Huawei)
  - feature_graphic_1024x500.png (Google Play, Indus Appstore)
  - Windows Store visual assets:
      * Square150x150Logo.png (150x150)
      * Square44x44Logo.png (44x44)
      * StoreLogo.png (50x50)
      * Wide310x150Logo.png (310x150)
      * SplashScreen.png (620x300)
"""

import os
import math
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ASSETS_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(os.path.dirname(ASSETS_DIR))
WINDOWS_ASSET_DIR = os.path.join(PROJECT_ROOT, "windows", "desktop", "assets")

# Palette
COLOR_BG_DARK = (11, 15, 25)          # Deep cosmic slate #0b0f19
COLOR_BG_SURFACE = (18, 24, 38)       # #121826
COLOR_BORDER = (30, 41, 59)           # #1e293b
COLOR_PRIMARY_BLUE = (37, 99, 235)    # Royal Blue #2563eb
COLOR_CYAN_ACCENT = (56, 189, 248)    # Light sky blue #38bdf8
COLOR_GOLD = (245, 158, 11)           # Warm amber gold #f59e0b
COLOR_WHITE = (255, 255, 255)
COLOR_TEXT_MUTED = (148, 163, 184)    # Slate 400


def get_default_font(size: int):
    """Attempts to load a standard system font, or falls back to default."""
    font_candidates = [
        "C:\\Windows\\Fonts\\segoeui.ttf",
        "C:\\Windows\\Fonts\\segoeuib.ttf",
        "C:\\Windows\\Fonts\\arial.ttf",
        "C:\\Windows\\Fonts\\arialbd.ttf"
    ]
    for p in font_candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                continue
    return ImageFont.load_default()


def draw_staunt_emblem(draw: ImageDraw.ImageDraw, cx: float, cy: float, radius: float):
    """Draws the crisp geometric STAUNT shield / sphere emblem."""
    # Outer ambient glow ring
    for r_offset in range(6, 0, -1):
        alpha_val = int(30 * (1 - r_offset / 7))
        draw.ellipse(
            [cx - radius - r_offset, cy - radius - r_offset, cx + radius + r_offset, cy + radius + r_offset],
            outline=(56, 189, 248, alpha_val),
            width=2
        )

    # Core background disc
    draw.ellipse(
        [cx - radius, cy - radius, cx + radius, cy + radius],
        fill=(14, 20, 34),
        outline=COLOR_PRIMARY_BLUE,
        width=max(2, int(radius * 0.06))
    )

    # Inner latitude / orbit arcs
    orbit_inset = radius * 0.25
    draw.ellipse(
        [cx - radius + orbit_inset, cy - radius + orbit_inset, cx + radius - orbit_inset, cy + radius - orbit_inset],
        outline=(56, 189, 248, 180),
        width=max(1, int(radius * 0.03))
    )

    # Central STAUNT "S" / vortex dynamic arcs
    s_rad = radius * 0.55
    # Upper sweeping loop
    draw.arc(
        [cx - s_rad, cy - s_rad * 1.1, cx + s_rad * 0.4, cy + s_rad * 0.2],
        start=135,
        end=340,
        fill=COLOR_CYAN_ACCENT,
        width=max(3, int(radius * 0.08))
    )
    # Lower sweeping loop
    draw.arc(
        [cx - s_rad * 0.4, cy - s_rad * 0.2, cx + s_rad, cy + s_rad * 1.1],
        start=315,
        end=160,
        fill=COLOR_PRIMARY_BLUE,
        width=max(3, int(radius * 0.08))
    )
    # Gold core nucleus
    draw.ellipse(
        [cx - radius * 0.12, cy - radius * 0.12, cx + radius * 0.12, cy + radius * 0.12],
        fill=COLOR_GOLD,
        outline=COLOR_WHITE,
        width=max(1, int(radius * 0.02))
    )


def generate_icon_512():
    """Generates 512x512 app icon."""
    size = (512, 512)
    img = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Rounded rectangle background
    margin = 16
    draw.rounded_rectangle(
        [margin, margin, size[0] - margin, size[1] - margin],
        radius=100,
        fill=COLOR_BG_DARK,
        outline=COLOR_BORDER,
        width=4
    )

    # Draw emblem in center
    cx, cy = size[0] / 2, size[1] / 2
    draw_staunt_emblem(draw, cx, cy, radius=180)

    out_path = os.path.join(ASSETS_DIR, "icon_512x512.png")
    img.save(out_path, format="PNG", optimize=True)
    print(f"Generated: {out_path} ({os.path.getsize(out_path)} bytes)")
    return out_path


def generate_feature_graphic_1024x500():
    """Generates 1024x500 Google Play & Indus promotional banner."""
    size = (1024, 500)
    # Google Play requires JPEG or 24-bit PNG with no alpha
    img = Image.new("RGB", size, COLOR_BG_DARK)
    draw = ImageDraw.Draw(img)

    # Gradient background simulation (left deep navy to right dark slate)
    for x in range(size[0]):
        blend = x / size[0]
        r = int(COLOR_BG_DARK[0] * (1 - blend) + COLOR_BG_SURFACE[0] * blend)
        g = int(COLOR_BG_DARK[1] * (1 - blend) + COLOR_BG_SURFACE[1] * blend)
        b = int(COLOR_BG_DARK[2] * (1 - blend) + COLOR_BG_SURFACE[2] * blend)
        draw.line([(x, 0), (x, size[1])], fill=(r, g, b))

    # Subtle ambient tech grid lines
    for gy in range(40, size[1], 60):
        draw.line([(0, gy), (size[0], gy)], fill=(18, 26, 44), width=1)
    for gx in range(40, size[0], 60):
        draw.line([(gx, 0), (gx, size[1])], fill=(18, 26, 44), width=1)

    # Emblem on the right side
    cx, cy = 760, 250
    draw_staunt_emblem(draw, cx, cy, radius=140)

    # Text typography on the left side
    font_title = get_default_font(52)
    font_sub = get_default_font(22)
    font_badge = get_default_font(14)

    # App Title
    draw.text((80, 130), "STAUNT", fill=COLOR_WHITE, font=font_title)
    draw.text((290, 145), "ULTRA", fill=COLOR_CYAN_ACCENT, font=font_sub)

    # Tagline
    draw.text((80, 205), "Ultra-Fast, Secure & Sovereign Web Browser", fill=COLOR_CYAN_ACCENT, font=font_sub)
    draw.text((80, 240), "Engineered with Zero-Knowledge Vault & Memory Shield", fill=COLOR_TEXT_MUTED, font=get_default_font(16))

    # Feature badges
    badges = [
        ("Zero Tracking", (30, 41, 59)),
        ("Hardware Accelerated", (30, 41, 59)),
        ("AES-256 Vault", (30, 41, 59)),
        ("Memory Shield", (30, 41, 59))
    ]
    bx = 80
    by = 310
    for label, b_bg in badges:
        text_w = len(label) * 8 + 24
        draw.rounded_rectangle([bx, by, bx + text_w, by + 32], radius=6, fill=b_bg, outline=COLOR_PRIMARY_BLUE, width=1)
        draw.text((bx + 12, by + 8), label, fill=COLOR_WHITE, font=font_badge)
        bx += text_w + 14

    out_path = os.path.join(ASSETS_DIR, "feature_graphic_1024x500.png")
    img.save(out_path, format="PNG", optimize=True)
    print(f"Generated: {out_path} ({os.path.getsize(out_path)} bytes)")
    return out_path


def generate_windows_tile_assets():
    """Generates standard Microsoft Store tile and manifest assets."""
    specs = {
        "Square150x150Logo.png": (150, 150, 52),
        "Square44x44Logo.png": (44, 44, 15),
        "StoreLogo.png": (50, 50, 18),
        "Wide310x150Logo.png": (310, 150, 50),
        "SplashScreen.png": (620, 300, 80)
    }

    generated = []
    for fname, (w, h, rad) in specs.items():
        img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        draw = ImageDraw.Draw(img)

        # Background fill
        draw.rectangle([0, 0, w, h], fill=COLOR_BG_DARK)

        if fname == "Wide310x150Logo.png":
            # Icon on left, text on right
            cx, cy = 80, 75
            draw_staunt_emblem(draw, cx, cy, radius=rad)
            f_title = get_default_font(26)
            f_sub = get_default_font(12)
            draw.text((150, 50), "STAUNT", fill=COLOR_WHITE, font=f_title)
            draw.text((152, 85), "Browser Ultra", fill=COLOR_CYAN_ACCENT, font=f_sub)
        elif fname == "SplashScreen.png":
            # Centered emblem with title underneath
            cx, cy = w / 2, h / 2 - 25
            draw_staunt_emblem(draw, cx, cy, radius=rad)
            f_splash = get_default_font(28)
            f_sub = get_default_font(14)
            draw.text((w / 2 - 58, h / 2 + 70), "STAUNT", fill=COLOR_WHITE, font=f_splash)
            draw.text((w / 2 - 50, h / 2 + 105), "Browser Ultra", fill=COLOR_CYAN_ACCENT, font=f_sub)
        else:
            cx, cy = w / 2, h / 2
            draw_staunt_emblem(draw, cx, cy, radius=rad)

        out_path = os.path.join(ASSETS_DIR, fname)
        img.save(out_path, format="PNG", optimize=True)
        print(f"Generated: {out_path} ({os.path.getsize(out_path)} bytes)")
        generated.append(out_path)

    return generated


def main():
    os.makedirs(ASSETS_DIR, exist_ok=True)
    print("=" * 60)
    print("  GENERATING STAUNT STORE GRAPHICAL ASSETS")
    print("=" * 60)
    generate_icon_512()
    generate_feature_graphic_1024x500()
    generate_windows_tile_assets()
    print("=" * 60)
    print("  ALL STORE GRAPHICAL ASSETS SUCCESSFULLY CREATED")
    print("=" * 60)


if __name__ == "__main__":
    main()
