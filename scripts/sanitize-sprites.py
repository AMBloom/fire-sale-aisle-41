#!/usr/bin/env python3
"""Sanitizes alpha on all public/assets/sprites/*.png and builds .tmp/sprint3-contact-sheet.png."""

from __future__ import annotations

import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path("/home/andrew/fire-sale-aisle-41")
SPRITES_DIR = REPO_ROOT / "public" / "assets" / "sprites"
OUT_SHEET = REPO_ROOT / ".tmp" / "sprint3-contact-sheet.png"
CONCRETE_RGBA = (0x8E, 0x94, 0x9E, 255)


def sanitize_png(path: Path) -> tuple[tuple[int, int], int, int]:
    img = Image.open(path).convert("RGBA")
    px = img.load()
    fixed = 0
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if 0 < a < 255:
                fixed += 1
            px[x, y] = (0, 0, 0, 0) if a < 128 else (r, g, b, 255)
    img.save(path, optimize=True)
    return img.size, path.stat().st_size, fixed


def composite_scaled(path: Path, scale: int = 4) -> Image.Image:
    spr = Image.open(path).convert("RGBA")
    bg = Image.new("RGBA", spr.size, CONCRETE_RGBA)
    comp = Image.alpha_composite(bg, spr).convert("RGB")
    return comp.resize((comp.width * scale, comp.height * scale), Image.Resampling.NEAREST)


def main() -> int:
    pngs = sorted(SPRITES_DIR.glob("*.png"))
    if not pngs:
        print("No PNGs found in public/assets/sprites/", file=sys.stderr)
        return 1

    print("=== Sprite Sanitizer Report ===")
    for p in pngs:
        size, bytes_len, fixed = sanitize_png(p)
        print(f"  {p.name:28s} {size[0]:3d}x{size[1]:3d}  {bytes_len:6d} B  semi_alpha_fixed={fixed}")

    # Build 4x nearest-neighbor visual review sheet on #8E949E concrete
    scale = 4
    atlas_up = composite_scaled(SPRITES_DIR / "brandon-atlas.png", scale)
    spotlight_up = composite_scaled(SPRITES_DIR / "brandon-spotlight.png", scale)
    elder_up = composite_scaled(SPRITES_DIR / "sample-elder-sheet.png", scale)
    cats_up = composite_scaled(SPRITES_DIR / "cats-sheet.png", scale)
    portraits = [
        ("portrait-brandon.png", composite_scaled(SPRITES_DIR / "portrait-brandon.png", scale)),
        ("portrait-forty.png", composite_scaled(SPRITES_DIR / "portrait-forty.png", scale)),
        ("portrait-elder.png", composite_scaled(SPRITES_DIR / "portrait-elder.png", scale)),
    ]

    pad = 20
    header_h = 56
    atlas_y = header_h + 24
    lower_y = atlas_y + atlas_up.height + 44
    sheet_w = max(atlas_up.width + pad * 2, 1980)
    sheet_h = lower_y + max(cats_up.height, spotlight_up.height, 260) + 48

    sheet = Image.new("RGB", (sheet_w, sheet_h), (0x1A, 0x1C, 0x2C))
    draw = ImageDraw.Draw(sheet)
    try:
        font_title = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", 20)
        font_sub = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", 14)
    except OSError:
        font_title = ImageFont.load_default()
        font_sub = ImageFont.load_default()

    draw.text((pad, 14), "SPRINT 3 — SANITIZED PIXELLAB & PROCEDURAL SPRITE CONTACT SHEET (4x NEAREST)", fill=(0xFF, 0xD1, 0x66), font=font_title)
    draw.text((pad, atlas_y - 20), "brandon-atlas.png (480x240 = 10x5 @ 48x48: idle / push / drift / toasted / victory_cake / idle_special)", fill=(0xA7, 0xF0, 0x70), font=font_sub)
    sheet.paste(atlas_up, (pad, atlas_y))

    cur_x = pad
    for name, img in portraits:
        draw.text((cur_x, lower_y - 20), name, fill=(0x72, 0xDC, 0xBB), font=font_sub)
        sheet.paste(img, (cur_x, lower_y))
        cur_x += img.width + 24

    draw.text((cur_x, lower_y - 20), "brandon-spotlight (64x64)", fill=(0x72, 0xDC, 0xBB), font=font_sub)
    sheet.paste(spotlight_up, (cur_x, lower_y))
    cur_x += spotlight_up.width + 24

    draw.text((cur_x, lower_y - 20), "sample-elder-sheet (4x 32x48)", fill=(0x72, 0xDC, 0xBB), font=font_sub)
    sheet.paste(elder_up, (cur_x, lower_y))
    cur_x += elder_up.width + 24

    draw.text((cur_x, lower_y - 20), "cats-sheet (3x4 @ 32x32)", fill=(0x72, 0xDC, 0xBB), font=font_sub)
    sheet.paste(cats_up, (cur_x, lower_y))

    OUT_SHEET.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT_SHEET)
    print(f"Saved contact sheet: {OUT_SHEET} ({sheet.size[0]}x{sheet.size[1]})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
