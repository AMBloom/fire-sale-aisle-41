#!/usr/bin/env python3
"""Builds Sample Elder (128x48 = 4x 32x48) and Stray Cats (96x128 = 3 frames x 4 coats of 32x32)."""

from __future__ import annotations

import sys
from pathlib import Path
from PIL import Image

REPO_ROOT = Path("/home/andrew/fire-sale-aisle-41")
ELDER_BASE = REPO_ROOT / ".tmp" / "elder-base.png"
CAT_BASE = REPO_ROOT / ".tmp" / "cat-side-tabby.png"
OUT_ELDER = REPO_ROOT / "public" / "assets" / "sprites" / "sample-elder-sheet.png"
OUT_CATS = REPO_ROOT / "public" / "assets" / "sprites" / "cats-sheet.png"

OUTLINE = (0x1A, 0x1C, 0x2C, 255)
PAPER_WHITE = (0xF4, 0xF4, 0xF4, 255)
STEEL_LIGHT = (0xC0, 0xCB, 0xDC, 255)
VOID_SHADOW = (0x12, 0x10, 0x14, 255)
VOID_BASE = (0x22, 0x1E, 0x22, 255)
VOID_HILITE = (0x3B, 0x35, 0x38, 255)
TABBY_LIGHT = (0xF4, 0xA2, 0x61, 255)
TABBY_MID = (0xE7, 0x6F, 0x51, 255)
TABBY_DARK = (0xB5, 0x52, 0x24, 255)
EYE_TUXEDO = (0x72, 0xDC, 0xBB, 255)
EYE_TABBY = (0xA7, 0xF0, 0x70, 255)
EYE_CALICO = (0x38, 0xB7, 0x64, 255)
EYE_VOID = (0xFF, 0xD1, 0x66, 255)
EAR_PINK = (0xF4, 0xA3, 0x94, 255)


def sanitize_alpha(img: Image.Image) -> Image.Image:
    out = img.convert("RGBA").copy()
    px = out.load()
    for y in range(out.height):
        for x in range(out.width):
            r, g, b, a = px[x, y]
            if a < 128:
                px[x, y] = (0, 0, 0, 0)
            else:
                px[x, y] = (r, g, b, 255)
    return out


def build_elder_sheet() -> Image.Image:
    base = sanitize_alpha(Image.open(ELDER_BASE))
    assert base.size == (32, 48)
    w, h = 32, 48

    def compose_elder(upper_dy: int, tray_dy: int, left_foot_dy: int, right_foot_dy: int, apron_dx: int) -> Image.Image:
        fr = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        src = base.load()
        dst = fr.load()

        # Legs/shoes (y >= 40)
        for y in range(40, h):
            for x in range(w):
                c = src[x, y]
                if c[3] == 0:
                    continue
                dy = left_foot_dy if x < 16 else right_foot_dy
                ny = y + dy
                if 0 <= ny < h:
                    dst[x, ny] = c

        # Apron & tray (y=21..39) + Head/hairnet (y=0..20)
        for y in range(0, 40):
            for x in range(w):
                c = src[x, y]
                if c[3] == 0:
                    continue
                dy = upper_dy
                dx = apron_dx if y >= 33 else 0
                if 9 <= x <= 22 and 25 <= y <= 32:
                    dy += tray_dy
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h:
                    dst[nx, ny] = c
        return fr

    # 4 frames: idle(0,1) + chase(0,2,1,3)
    f0 = compose_elder(0, 0, 0, 0, 0)
    f1 = compose_elder(1, -1, 0, 0, 0)
    f2 = compose_elder(0, -1, -2, 0, -1)
    f3 = compose_elder(1, 0, 0, -2, 1)

    sheet = Image.new("RGBA", (w * 4, h), (0, 0, 0, 0))
    for i, fr in enumerate((f0, f1, f2, f3)):
        sheet.paste(fr, (i * w, 0))
    return sheet


def classify_tabby_pixel(r: int, g: int, b: int) -> str:
    if r < 50 and g < 50 and b < 55:
        return "outline"
    if r > 215 and g > 215 and b > 215:
        return "white"
    if g > r and g > 80:
        return "eye"
    if r > 180 and b > 115 and g < 215:
        return "ear_pink"
    # Fur brightness classification
    if r >= 220 and g >= 135:
        return "fur_light"
    if r >= 175:
        return "fur_mid"
    return "fur_dark"


def recolor_cat(base: Image.Image, coat: str) -> Image.Image:
    out = Image.new("RGBA", base.size, (0, 0, 0, 0))
    src = base.load()
    dst = out.load()

    for y in range(base.height):
        for x in range(base.width):
            r, g, b, a = src[x, y]
            if a == 0:
                continue
            kind = classify_tabby_pixel(r, g, b)
            if kind == "outline":
                dst[x, y] = OUTLINE
                continue
            if kind == "eye":
                dst[x, y] = {
                    "tuxedo": EYE_TUXEDO,
                    "tabby": EYE_TABBY,
                    "calico": EYE_CALICO,
                    "void": EYE_VOID,
                }[coat]
                continue
            if kind == "ear_pink":
                if coat == "void":
                    dst[x, y] = VOID_HILITE
                elif coat == "tuxedo":
                    dst[x, y] = STEEL_LIGHT
                else:
                    dst[x, y] = EAR_PINK
                continue

            if coat == "tabby":
                if kind == "white":
                    dst[x, y] = PAPER_WHITE
                elif kind == "fur_light":
                    dst[x, y] = TABBY_LIGHT
                elif kind == "fur_mid":
                    dst[x, y] = TABBY_MID
                else:
                    dst[x, y] = TABBY_DARK
            elif coat == "tuxedo":
                if kind == "white":
                    dst[x, y] = PAPER_WHITE
                elif x >= 19 and y >= 15:
                    # White muzzle/chin
                    dst[x, y] = PAPER_WHITE
                elif kind == "fur_light":
                    dst[x, y] = VOID_HILITE
                elif kind == "fur_mid":
                    dst[x, y] = VOID_BASE
                else:
                    dst[x, y] = VOID_SHADOW
            elif coat == "calico":
                # Tri-color white coat with ginger & dark patches
                in_dark_patch = (3 <= x <= 9 and y <= 14) or (17 <= x <= 22 and 7 <= y <= 12)
                in_ginger_patch = (10 <= x <= 16 and 11 <= y <= 17) or (22 <= x <= 26 and 9 <= y <= 14)
                if in_dark_patch:
                    dst[x, y] = VOID_BASE if kind != "fur_dark" else VOID_SHADOW
                elif in_ginger_patch:
                    dst[x, y] = TABBY_LIGHT if kind == "fur_light" else TABBY_MID
                else:
                    dst[x, y] = PAPER_WHITE if kind != "fur_dark" else STEEL_LIGHT
            elif coat == "void":
                if kind == "white":
                    dst[x, y] = VOID_HILITE
                elif kind == "fur_light":
                    dst[x, y] = VOID_HILITE
                elif kind == "fur_mid":
                    dst[x, y] = VOID_BASE
                else:
                    dst[x, y] = VOID_SHADOW
    return out


def make_cat_walk_b(walk_a: Image.Image) -> Image.Image:
    w, h = walk_a.size
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    src = walk_a.load()
    dst = out.load()

    # Tail sway (+1px right, +1px down) and body bounce (+1px down)
    for y in range(0, 20):
        for x in range(w):
            c = src[x, y]
            if c[3] == 0:
                continue
            dx = 1 if x <= 10 and y <= 11 else 0
            dy = 1
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h:
                dst[nx, ny] = c

    # Gathered legs (y >= 20): back legs forward +2px, front legs tucked -2px
    for y in range(20, h):
        for x in range(w):
            c = src[x, y]
            if c[3] == 0:
                continue
            dx = 2 if x <= 14 else -2
            nx = x + dx
            if 0 <= nx < w:
                dst[nx, y] = c
    return out


def make_cat_loaf(walk_a: Image.Image, coat: str) -> Image.Image:
    """Cozy tucked loaf pose sharing exact palette & head identity."""
    w, h = walk_a.size
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    src = walk_a.load()
    dst = out.load()

    # Copy torso core (x=8..17, y=12..21) shifted down +3px onto ground
    for y in range(12, 22):
        for x in range(8, 18):
            c = src[x, y]
            if c[3] != 0:
                dst[x, y + 3] = c

    # Curled tail tucked low beside haunch (x=4..9, y=19..24)
    tail_color = {
        "tuxedo": VOID_BASE,
        "tabby": TABBY_MID,
        "calico": PAPER_WHITE,
        "void": VOID_BASE,
    }[coat]
    for x in range(5, 10):
        dst[x, 22] = OUTLINE
        dst[x, 23] = tail_color
        dst[x, 24] = OUTLINE
    dst[4, 23] = OUTLINE

    # Copy head (x=15..28, y=6..19) lowered +4px onto resting loaf
    for y in range(6, 20):
        for x in range(15, 29):
            c = src[x, y]
            if c[3] != 0 and y + 4 < h:
                dst[x, y + 4] = c

    # Clean bottom loaf contour at y=25
    for x in range(7, 25):
        if dst[x, 24][3] != 0 or dst[x, 23][3] != 0:
            dst[x, 25] = OUTLINE
    return out


def main() -> int:
    elder_sheet = build_elder_sheet()
    OUT_ELDER.parent.mkdir(parents=True, exist_ok=True)
    elder_sheet.save(OUT_ELDER)

    cat_base = sanitize_alpha(Image.open(CAT_BASE))
    assert cat_base.size == (32, 32)
    coats = ("tuxedo", "tabby", "calico", "void")
    cats_sheet = Image.new("RGBA", (32 * 3, 32 * 4), (0, 0, 0, 0))
    for row_idx, coat in enumerate(coats):
        walk_a = recolor_cat(cat_base, coat)
        walk_b = make_cat_walk_b(walk_a)
        loaf = make_cat_loaf(walk_a, coat)
        for col_idx, frame in enumerate((walk_a, walk_b, loaf)):
            cats_sheet.paste(frame, (col_idx * 32, row_idx * 32))

    cats_sheet.save(OUT_CATS)
    print(f"Built {OUT_ELDER} ({elder_sheet.size}) and {OUT_CATS} ({cats_sheet.size})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
