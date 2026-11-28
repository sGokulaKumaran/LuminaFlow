#!/usr/bin/env python3
"""Generate an alpha-masked 1024x1024 transparent RGBA PNG icon for LuminaFlow."""

import argparse
from pathlib import Path
from PIL import Image

DEFAULT_INPUT = (
    r"C:/Users/gokul/.gemini/antigravity/brain/eb9568c5-116a-45d4-ba94-2347f6a1d9df/"
    r".user_uploaded/media_1795844099753_f2811d02.jpg"
)
DEFAULT_OUTPUT = Path(__file__).resolve().parent / "lumina-icon-1024.png"

# Verified superellipse geometry of the centered matte charcoal squircle
CX = 511.5
CY = 510.5
SEMI_A = 380.5
SEMI_B = 385.0
EXPONENT = 5.2
TARGET_SIZE = 1024
INNER_MAX_DIM = 920


def build_squircle_mask(width: int, height: int) -> Image.Image:
    """Build an anti-aliased superellipse alpha mask using pure Python + Pillow."""
    inv_p = 1.0 / EXPONENT
    x_terms = [(abs(x - CX) / SEMI_A) ** EXPONENT for x in range(width)]
    y_terms = [(abs(y - CY) / SEMI_B) ** EXPONENT for y in range(height)]

    buf = bytearray(width * height)
    idx = 0
    for yt in y_terms:
        for xt in x_terms:
            r = (xt + yt) ** inv_p
            if r <= 0.997:
                buf[idx] = 255
            elif r >= 1.001:
                buf[idx] = 0
            else:
                alpha = (1.001 - r) / 0.004
                buf[idx] = max(0, min(255, int(alpha * 255.0)))
            idx += 1

    return Image.frombytes("L", (width, height), bytes(buf))


def generate_icon(input_path: Path, output_path: Path) -> None:
    src = Image.open(input_path).convert("RGBA")
    width, height = src.size
    if (width, height) != (TARGET_SIZE, TARGET_SIZE):
        src = src.resize((TARGET_SIZE, TARGET_SIZE), Image.Resampling.LANCZOS)
        width, height = TARGET_SIZE, TARGET_SIZE

    mask = build_squircle_mask(width, height)
    src.putalpha(mask)

    bbox = src.getbbox()
    if bbox is None:
        raise RuntimeError("Generated alpha mask produced an empty image")

    cropped = src.crop(bbox)
    cw, ch = cropped.size
    scale = INNER_MAX_DIM / max(cw, ch)
    new_w = max(1, round(cw * scale))
    new_h = max(1, round(ch * scale))
    resized = cropped.resize((new_w, new_h), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (TARGET_SIZE, TARGET_SIZE), (0, 0, 0, 0))
    offset_x = (TARGET_SIZE - new_w) // 2
    offset_y = (TARGET_SIZE - new_h) // 2
    canvas.paste(resized, (offset_x, offset_y), resized)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(output_path, format="PNG")
    print(f"Generated {output_path} ({TARGET_SIZE}x{TARGET_SIZE} RGBA, cropped {cw}x{ch} -> {new_w}x{new_h})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate LuminaFlow alpha-masked 1024x1024 icon PNG")
    parser.add_argument("--input", type=Path, default=Path(DEFAULT_INPUT), help="Source icon image path")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Output 1024x1024 PNG path")
    args = parser.parse_args()
    generate_icon(args.input, args.output)


if __name__ == "__main__":
    main()
