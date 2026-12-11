#!/usr/bin/env python3
"""Deterministically assembles Brandon's 48x48 animated spritesheet from verified PixelLab base directions."""

from __future__ import annotations

import sys
from pathlib import Path
from PIL import Image

REPO_ROOT = Path("/home/andrew/fire-sale-aisle-41")
BASE_DIR = REPO_ROOT / ".tmp" / "spike" / "brandon-character"
OUT_PATH = REPO_ROOT / "public" / "assets" / "sprites" / "brandon-atlas.png"

CELL = 48
COLS = 10
ROWS = 5

OUTLINE = (0x1A, 0x1C, 0x2C, 255)
HAIR_BASE = (0x22, 0x1E, 0x22, 255)
HAIR_HILITE = (0x3B, 0x35, 0x38, 255)
SKIN_BASE = (0xB5, 0x74, 0x45, 255)
SKIN_HILITE = (0xD8, 0x9C, 0x6A, 255)
SKIN_SHADOW = (0x7E, 0x47, 0x28, 255)
HENLEY_BASE = (0xCF, 0xC7, 0xB8, 255)
HENLEY_HILITE = (0xEA, 0xE4, 0xD7, 255)
HENLEY_TRIM = (0x2A, 0x2D, 0x34, 255)
SOOT_DARK = (0x22, 0x1E, 0x22, 255)
SOOT_MID = (0x48, 0x4E, 0x58, 255)
EYE_WHITE = (0xF4, 0xF4, 0xF4, 255)
EMBER_GOLD = (0xFF, 0xD1, 0x66, 255)
EMBER_ORANGE = (0xFF, 0x8C, 0x24, 255)
RED_BASE = (0xE6, 0x39, 0x46, 255)
RED_HILITE = (0xFF, 0x6B, 0x6B, 255)
CYAN_BASE = (0x00, 0xBB, 0xF9, 255)
CYAN_HILITE = (0x72, 0xEF, 0xDD, 255)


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


def reinforce_north_crimson_shoe(north: Image.Image) -> Image.Image:
    """Ensure Brandon's crimson sneaker heel on north view pops as brightly as his cyan shoe."""
    out = north.copy()
    px = out.load()
    for y in range(39, 44):
        for x in range(26, 34):
            r, g, b, a = px[x, y]
            if a == 255 and r >= 100 and g <= 45:
                px[x, y] = RED_HILITE if r >= 180 else RED_BASE
    return out


def shift_region(
    img: Image.Image,
    x0: int,
    y0: int,
    x1: int,
    y1: int,
    dx: int,
    dy: int,
    clear_src: bool = True,
) -> Image.Image:
    out = img.copy()
    src_px = img.load()
    dst_px = out.load()
    if clear_src:
        for y in range(max(0, y0), min(CELL, y1)):
            for x in range(max(0, x0), min(CELL, x1)):
                dst_px[x, y] = (0, 0, 0, 0)
    for y in range(max(0, y0), min(CELL, y1)):
        for x in range(max(0, x0), min(CELL, x1)):
            c = src_px[x, y]
            if c[3] == 0:
                continue
            nx = x + dx
            ny = y + dy
            if 0 <= nx < CELL and 0 <= ny < CELL:
                dst_px[nx, ny] = c
    return out


def compose_upper_lower(
    base: Image.Image,
    split_y: int,
    upper_dx: int,
    upper_dy: int,
    left_box: tuple[int, int, int, int] | None = None,
    left_delta: tuple[int, int] = (0, 0),
    right_box: tuple[int, int, int, int] | None = None,
    right_delta: tuple[int, int] = (0, 0),
) -> Image.Image:
    out = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
    src = base.load()
    dst = out.load()

    # Paint legs/shoes first
    for y in range(split_y, CELL):
        for x in range(CELL):
            c = src[x, y]
            if c[3] == 0:
                continue
            dx, dy = 0, 0
            if left_box and left_box[0] <= x < left_box[2] and left_box[1] <= y < left_box[3]:
                dx, dy = left_delta
            elif right_box and right_box[0] <= x < right_box[2] and right_box[1] <= y < right_box[3]:
                dx, dy = right_delta
            nx = x + dx
            ny = y + dy
            if 0 <= nx < CELL and 0 <= ny < CELL:
                dst[nx, ny] = c

    # Paint upper body over top
    for y in range(0, split_y):
        for x in range(CELL):
            c = src[x, y]
            if c[3] == 0:
                continue
            nx = x + upper_dx
            ny = y + upper_dy
            if 0 <= nx < CELL and 0 <= ny < CELL:
                dst[nx, ny] = c

    return out


def make_idle_pair(base: Image.Image, split_y: int = 34) -> list[Image.Image]:
    f0 = base.copy()
    f1 = compose_upper_lower(base, split_y=split_y, upper_dx=0, upper_dy=1)
    return [f0, f1]


def make_push_down(south: Image.Image) -> list[Image.Image]:
    frames: list[Image.Image] = []
    configs = [
        (0, 0, (0, -2), (0, 0)),
        (0, 1, (0, 0), (0, 0)),
        (0, 0, (0, 0), (0, -2)),
        (0, 1, (0, 0), (0, 0)),
    ]
    for upper_dx, upper_dy, l_delta, r_delta in configs:
        fr = compose_upper_lower(
            south,
            split_y=36,
            upper_dx=upper_dx,
            upper_dy=upper_dy,
            left_box=(10, 36, 24, 48),
            left_delta=l_delta,
            right_box=(24, 36, 40, 48),
            right_delta=r_delta,
        )
        # Nudge lower arms slightly forward/down toward cart grip
        px = fr.load()
        for x in (11, 12, 35, 36):
            if px[x, 34][3] == 255:
                px[x, 35] = SKIN_BASE
                px[x, 36] = OUTLINE
        frames.append(fr)
    return frames


def make_push_up(north: Image.Image) -> list[Image.Image]:
    frames: list[Image.Image] = []
    # Expressive hip/rear hustle (-1, 0, +1, 0) + alternating sneaker lift
    configs = [
        (-1, 0, (0, -2), (0, 0)),
        (0, 1, (0, 0), (0, 0)),
        (1, 0, (0, 0), (0, -2)),
        (0, 1, (0, 0), (0, 0)),
    ]
    for hip_dx, upper_dy, l_delta, r_delta in configs:
        fr = compose_upper_lower(
            north,
            split_y=36,
            upper_dx=0,
            upper_dy=upper_dy,
            left_box=(12, 36, 24, 48),
            left_delta=l_delta,
            right_box=(24, 36, 36, 48),
            right_delta=r_delta,
        )
        if hip_dx != 0:
            # Subtle 1px contoured rear/hip sway in y=26..35
            fr = shift_region(fr, 14, 26, 35, 35, hip_dx, 0, clear_src=True)
            # Keep torso head/shoulders anchored from base
            base_px = north.load()
            fr_px = fr.load()
            for y in range(1, 26):
                for x in range(CELL):
                    ny = y + upper_dy
                    if 0 <= ny < CELL and base_px[x, y][3] == 255:
                        fr_px[x, ny] = base_px[x, y]
        frames.append(fr)
    return frames


def make_push_side(base: Image.Image, facing_left: bool) -> list[Image.Image]:
    """4-frame scissor stride keeping both red & cyan sneakers visible and belly/rear silhouette crisp."""
    frames: list[Image.Image] = []
    if facing_left:
        # In west.png: red shoe sits at x<=20, y=38..42 (back/left leg); cyan shoe at x>=17, y=41..46 (front)
        stride_deltas = [
            ((-1, -1), (1, 0), 0),
            ((0, 0), (0, 0), 1),
            ((1, 0), (-1, -1), 0),
            ((0, 0), (0, 0), 1),
        ]
        for red_d, cyan_d, body_dy in stride_deltas:
            fr = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            src = base.load()
            dst = fr.load()
            for y in range(37, CELL):
                for x in range(CELL):
                    c = src[x, y]
                    if c[3] == 0:
                        continue
                    is_red_zone = x <= 20 and y <= 42
                    dx, dy = red_d if is_red_zone else cyan_d
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < CELL and 0 <= ny < CELL:
                        dst[nx, ny] = c
            for y in range(0, 37):
                for x in range(CELL):
                    c = src[x, y]
                    if c[3] == 0:
                        continue
                    ny = y + body_dy
                    if 0 <= ny < CELL:
                        dst[x, ny] = c
            if dst[15, 29][3] == 0 and dst[17, 29][3] == 255:
                dst[15, 29] = OUTLINE
                dst[16, 29] = SKIN_BASE
            frames.append(fr)
    else:
        # In east.png: cyan shoe sits at y=38..41, x>=25; red shoe sits at y=41..46
        stride_deltas = [
            ((1, 0), (-1, -1), 0),
            ((0, 0), (0, 0), 1),
            ((-1, -1), (1, 0), 0),
            ((0, 0), (0, 0), 1),
        ]
        for red_d, cyan_d, body_dy in stride_deltas:
            fr = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
            src = base.load()
            dst = fr.load()
            for y in range(37, CELL):
                for x in range(CELL):
                    c = src[x, y]
                    if c[3] == 0:
                        continue
                    is_cyan_zone = y <= 41 and x >= 25
                    dx, dy = cyan_d if is_cyan_zone else red_d
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < CELL and 0 <= ny < CELL:
                        dst[nx, ny] = c
            for y in range(0, 37):
                for x in range(CELL):
                    c = src[x, y]
                    if c[3] == 0:
                        continue
                    ny = y + body_dy
                    if 0 <= ny < CELL:
                        dst[x, ny] = c
            if dst[32, 29][3] == 0 and dst[30, 29][3] == 255:
                dst[32, 29] = OUTLINE
                dst[31, 29] = SKIN_BASE
            frames.append(fr)
    return frames


def make_drift_pair(base: Image.Image, lean_dx: int, lean_dy: int) -> list[Image.Image]:
    f0 = compose_upper_lower(base, split_y=36, upper_dx=lean_dx, upper_dy=lean_dy + 1)
    f1 = compose_upper_lower(
        base,
        split_y=36,
        upper_dx=lean_dx,
        upper_dy=lean_dy + 2,
        left_box=(0, 36, 24, 48),
        left_delta=(-1 if lean_dx == 0 else 0, -1),
        right_box=(24, 36, 48, 48),
        right_delta=(1 if lean_dx == 0 else 0, 0),
    )
    return [f0, f1]


def make_toasted_frames(south: Image.Image) -> list[Image.Image]:
    frames: list[Image.Image] = []
    soot_spots = [
        [(20, 11), (27, 12), (22, 19), (26, 23), (17, 25), (30, 22), (24, 29)],
        [(19, 10), (28, 11), (21, 20), (27, 24), (18, 27), (29, 21), (23, 28)],
        [(21, 12), (26, 10), (23, 18), (25, 25), (16, 24), (31, 23), (22, 30)],
    ]
    for i in range(3):
        fr = south.copy()
        px = fr.load()
        # Frizz hair spikes above head
        for sx, sy in [(18, 1), (20, 0), (23, 0), (26, 0), (29, 1), (17, 3), (30, 3)]:
            px[sx, sy] = OUTLINE
        for sx, sy in [(20, 1), (24, 1), (27, 1)]:
            px[sx, sy] = HAIR_BASE

        # Wide shocked eyes
        for ex in (19, 26):
            for ey in (9, 10):
                px[ex, ey] = EYE_WHITE
                px[ex + 1, ey] = EYE_WHITE
            px[ex + (i % 2), 10] = OUTLINE
        # Shocked open 'O' mouth
        for mx in range(22, 26):
            for my in range(12, 14):
                px[mx, my] = OUTLINE

        # Soot dusting
        for sx, sy in soot_spots[i]:
            if px[sx, sy][3] == 255:
                px[sx, sy] = SOOT_MID if (sx + sy) % 2 == 0 else SOOT_DARK

        # Rising smoke/ember pixels
        smoke_y = 2 - (i % 2)
        for dx_off in (-4, 4):
            cx = 24 + dx_off
            px[cx, smoke_y] = SOOT_MID
            px[cx + 1, smoke_y + 1] = EMBER_GOLD if i == 1 else SOOT_DARK
        if i == 2:
            px[15, 16] = EMBER_ORANGE
            px[33, 18] = EMBER_GOLD

        if i == 1:
            fr = shift_region(fr, 0, 0, CELL, CELL, 0, -1, clear_src=True)
        frames.append(fr)
    return frames


def make_victory_frames(south: Image.Image) -> list[Image.Image]:
    frames: list[Image.Image] = []
    # Build raised-arm template from south: clear hanging outer arms (x=8..14 & x=33..39, y=22..36)
    template = south.copy()
    tpx = template.load()
    for y in range(21, 37):
        for x in list(range(8, 15)) + list(range(33, 40)):
            tpx[x, y] = (0, 0, 0, 0)

    # Restore clean torso side outline at x=15 and x=32
    for y in range(21, 34):
        if tpx[16, y][3] == 255:
            tpx[15, y] = OUTLINE
        if tpx[31, y][3] == 255:
            tpx[32, y] = OUTLINE

    # Draw chunky raised celebratory sleeves + golden-brown fists above shoulders
    def draw_raised_arms(img: Image.Image, lift_y: int) -> None:
        px = img.load()
        for side in (-1, 1):
            base_x = 13 if side == -1 else 34
            for dy in range(0, 12):
                y = 20 - dy + lift_y
                x = base_x + side * (dy // 4)
                if not (3 <= x < CELL - 3 and 2 <= y < CELL - 2):
                    continue
                is_fist = dy >= 8
                fill = SKIN_HILITE if (is_fist and dy == 9) else SKIN_BASE if is_fist else HENLEY_HILITE if dy % 3 != 0 else HENLEY_TRIM
                px[x - 2, y] = OUTLINE
                px[x - 1, y] = fill
                px[x, y] = fill if not is_fist else SKIN_HILITE
                px[x + 1, y] = fill if not is_fist else SKIN_SHADOW
                px[x + 2, y] = OUTLINE
                if dy == 11:
                    for ox in range(-1, 2):
                        px[x + ox, y - 1] = OUTLINE

    hops = [(0, 0, (0, 0), (0, 0)), (-3, 1, (0, -2), (0, 0)), (-1, 0, (0, 0), (0, 0)), (-3, 1, (0, 0), (0, -2))]
    for hop_dy, arm_lift, l_delta, r_delta in hops:
        fr = compose_upper_lower(
            template,
            split_y=36,
            upper_dx=0,
            upper_dy=0,
            left_box=(10, 36, 24, 48),
            left_delta=l_delta,
            right_box=(24, 36, 40, 48),
            right_delta=r_delta,
        )
        draw_raised_arms(fr, arm_lift)
        px = fr.load()
        for mx in range(21, 27):
            px[mx, 11] = EYE_WHITE
        if hop_dy != 0:
            fr = shift_region(fr, 0, 3, CELL, CELL, 0, hop_dy, clear_src=True)
        frames.append(fr)
    return frames


def make_idle_special_frames(south: Image.Image) -> list[Image.Image]:
    """3-second idle Easter egg: camera glance smirk + belly pat."""
    frames: list[Image.Image] = []
    for step in range(3):
        fr = south.copy()
        px = fr.load()
        # Deadpan camera glance & smirk
        px[20, 10] = EYE_WHITE
        px[21, 10] = OUTLINE
        px[26, 10] = EYE_WHITE
        px[27, 10] = OUTLINE
        px[22, 12] = EYE_WHITE
        px[23, 12] = EYE_WHITE
        px[25, 11] = SKIN_HILITE

        if step in (1, 2):
            # Fold left-side arm smoothly across belly to give a proud pat
            for y in range(25, 36):
                for x in range(8, 15):
                    px[x, y] = (0, 0, 0, 0)
            for y in range(25, 34):
                if px[15, y][3] == 255:
                    px[14, y] = OUTLINE
            pat_y = 26 if step == 1 else 27
            # Upper arm bend connecting shoulder (x=11..14) continuously to belly hand (x=18..22)
            for x in range(10, 15):
                px[x, pat_y - 2] = HENLEY_BASE
                px[x, pat_y - 1] = HENLEY_HILITE
            for x in range(11, 22):
                px[x, pat_y - 1] = OUTLINE if x >= 15 else HENLEY_HILITE
                px[x, pat_y] = HENLEY_HILITE if x < 18 else SKIN_BASE
                px[x, pat_y + 1] = HENLEY_BASE if x < 18 else SKIN_HILITE
                px[x, pat_y + 2] = OUTLINE
            px[10, pat_y] = OUTLINE
            px[10, pat_y + 1] = OUTLINE
            px[22, pat_y] = OUTLINE
            px[22, pat_y + 1] = OUTLINE
        frames.append(fr)
    return frames


def run_qa(sheet: Image.Image) -> None:
    assert sheet.size == (COLS * CELL, ROWS * CELL), f"Unexpected sheet size {sheet.size}"
    assert sheet.width % CELL == 0 and sheet.height % CELL == 0

    px = sheet.load()
    semi_alpha = 0
    for y in range(sheet.height):
        for x in range(sheet.width):
            a = px[x, y][3]
            if 0 < a < 255:
                semi_alpha += 1
    assert semi_alpha == 0, f"Found {semi_alpha} semi-transparent pixels in brandon-atlas.png!"

    directional_indices = list(range(0, 8)) + list(range(10, 18)) + list(range(20, 28)) + list(range(30, 38))
    for idx in directional_indices:
        col = idx % COLS
        row = idx // COLS
        x0, y0 = col * CELL, row * CELL
        red_cnt = 0
        cyan_cnt = 0
        for y in range(35, CELL):
            for x in range(CELL):
                r, g, b, a = px[x0 + x, y0 + y]
                if a == 255:
                    if r >= 150 and g <= 105 and b <= 115:
                        red_cnt += 1
                    if b >= 140 and r <= 120:
                        cyan_cnt += 1
        assert red_cnt >= 4, f"Frame {idx} missing crimson sneaker pixels (got {red_cnt})"
        assert cyan_cnt >= 4, f"Frame {idx} missing cyan sneaker pixels (got {cyan_cnt})"

    # Ensure push_down (10..13) never flipped 180° (face skin pixels stay visible in y=6..16)
    for idx in range(10, 14):
        col = idx % COLS
        row = idx // COLS
        x0, y0 = col * CELL, row * CELL
        skin_face_px = 0
        for y in range(6, 17):
            for x in range(16, 32):
                r, g, b, a = px[x0 + x, y0 + y]
                if a == 255 and r >= 165 and 95 <= g <= 170 and b <= 115:
                    skin_face_px += 1
        assert skin_face_px >= 20, f"Frame {idx} failed anti-180-flip face QA (skin_face_px={skin_face_px})"


def main() -> int:
    south = sanitize_alpha(Image.open(BASE_DIR / "south.png"))
    north = reinforce_north_crimson_shoe(sanitize_alpha(Image.open(BASE_DIR / "north.png")))
    west = sanitize_alpha(Image.open(BASE_DIR / "west.png"))
    east = sanitize_alpha(Image.open(BASE_DIR / "east.png"))

    frames: dict[int, Image.Image] = {}

    # Row 0: idles (0..7)
    for i, fr in enumerate(make_idle_pair(south, split_y=34)):
        frames[0 + i] = fr
    for i, fr in enumerate(make_idle_pair(north, split_y=34)):
        frames[2 + i] = fr
    for i, fr in enumerate(make_idle_pair(west, split_y=35)):
        frames[4 + i] = fr
    for i, fr in enumerate(make_idle_pair(east, split_y=35)):
        frames[6 + i] = fr

    # Row 1: push_down (10..13), push_up (14..17)
    for i, fr in enumerate(make_push_down(south)):
        frames[10 + i] = fr
    for i, fr in enumerate(make_push_up(north)):
        frames[14 + i] = fr

    # Row 2: push_left (20..23), push_right (24..27)
    for i, fr in enumerate(make_push_side(west, facing_left=True)):
        frames[20 + i] = fr
    for i, fr in enumerate(make_push_side(east, facing_left=False)):
        frames[24 + i] = fr

    # Row 3: drift (30..37)
    for i, fr in enumerate(make_drift_pair(south, 0, 1)):
        frames[30 + i] = fr
    for i, fr in enumerate(make_drift_pair(north, 0, -1)):
        frames[32 + i] = fr
    for i, fr in enumerate(make_drift_pair(west, -2, 0)):
        frames[34 + i] = fr
    for i, fr in enumerate(make_drift_pair(east, 2, 0)):
        frames[36 + i] = fr

    # Row 4: toasted (40..42), victory_cake (43..46), idle_special (47..49)
    for i, fr in enumerate(make_toasted_frames(south)):
        frames[40 + i] = fr
    for i, fr in enumerate(make_victory_frames(south)):
        frames[43 + i] = fr
    for i, fr in enumerate(make_idle_special_frames(south)):
        frames[47 + i] = fr

    sheet = Image.new("RGBA", (COLS * CELL, ROWS * CELL), (0, 0, 0, 0))
    for idx, fr in frames.items():
        col = idx % COLS
        row = idx // COLS
        sheet.paste(fr, (col * CELL, row * CELL))

    run_qa(sheet)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT_PATH)
    print(f"Built & verified {OUT_PATH} ({sheet.size[0]}x{sheet.size[1]}, {len(frames)} populated frames)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
