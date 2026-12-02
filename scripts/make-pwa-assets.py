#!/usr/bin/env python3
"""
Draws the pictures that make the web version an installable app: the app icons (public/icons) and the launch screen an iPhone or
iPad shows while the installed app starts (public/splash, one per screen in src/utils/iosScreens.json).

The pictures are committed, so this only needs to run when the artwork or the list of screens changes:

    pip install pillow
    python3 scripts/make-pwa-assets.py

The compass is the one on the browser tab (assets/images/favicon-compass.png), drawn again here at any size from the map's
palette (src/theme/colors.ts), so it stays sharp from 180 pixels to a tablet's whole screen.
"""
import json
import math
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..'))
NIGHT = (0x14, 0x23, 0x2E)
DISC = (0x1B, 0x33, 0x42)
BRASS = (0xB8, 0x89, 0x2B)
BRASS_DARK = (0x8A, 0x65, 0x1C)
GILT = (0xF2, 0xD2, 0x7A)
PAPER = (0xF3, 0xE5, 0xBD)
PAPER_DARK = (0xC9, 0xB1, 0x7A)
WAX = (0x8F, 0x26, 0x19)
WAX_LIGHT = (0xB3, 0x39, 0x2B)


def compass(diameter):
    """The compass rose in its brass ring, `diameter` pixels across, transparent outside the ring."""
    k = 4
    size = diameter * k
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    c = size / 2
    r = size / 2

    d.ellipse([c - r, c - r, c + r, c + r], fill=BRASS)
    inner = r * 0.93
    d.ellipse([c - inner, c - inner, c + inner, c + inner], fill=DISC)
    ring = r * 0.80
    d.ellipse([c - ring, c - ring, c + ring, c + ring], outline=GILT, width=max(1, round(r * 0.016)))
    for i in range(32):  # the tick marks of the card
        a = math.tau * i / 32
        long = i % 4 == 0
        a0, a1 = ring * (0.90 if long else 0.95), ring * 1.0
        d.line(
            [(c + math.sin(a) * a0, c - math.cos(a) * a0), (c + math.sin(a) * a1, c - math.cos(a) * a1)],
            fill=GILT,
            width=max(1, round(r * (0.022 if long else 0.012))),
        )

    def point(angle, length, half, shoulder, left, right):
        u = (math.sin(angle), -math.cos(angle))
        v = (math.cos(angle), math.sin(angle))
        tip = (c + u[0] * length, c + u[1] * length)
        sl = (c + u[0] * shoulder - v[0] * half, c + u[1] * shoulder - v[1] * half)
        sr = (c + u[0] * shoulder + v[0] * half, c + u[1] * shoulder + v[1] * half)
        d.polygon([(c, c), tip, sl], fill=left)
        d.polygon([(c, c), tip, sr], fill=right)

    for i in range(4):  # the four short points between the main ones
        point(math.tau * (i + 0.5) / 4, r * 0.50, r * 0.095, r * 0.15, BRASS, BRASS_DARK)
    for i in range(4):  # north in wax red, the others in paper
        a = math.tau * i / 4
        if i == 0:
            point(a, r * 0.74, r * 0.16, r * 0.21, WAX_LIGHT, WAX)
        else:
            point(a, r * 0.74, r * 0.16, r * 0.21, PAPER, PAPER_DARK)
    hub = r * 0.075
    d.ellipse([c - hub, c - hub, c + hub, c + hub], fill=WAX)
    dot = r * 0.032
    d.ellipse([c - dot, c - dot, c + dot, c + dot], fill=GILT)
    return img.resize((diameter, diameter), Image.LANCZOS)


def icon(side, ring_share):
    """A square icon: the night sea with the compass on it, the ring `ring_share` of the side across."""
    img = Image.new('RGB', (side, side), NIGHT)
    rose = compass(round(side * ring_share))
    img.paste(rose, ((side - rose.width) // 2, (side - rose.height) // 2), rose)
    return img


def splash(width, height):
    img = Image.new('RGB', (width, height), NIGHT)
    short = min(width, height)
    rose = compass(round(short * 0.40))
    top = round(height * 0.5 - rose.height * 0.62)
    img.paste(rose, ((width - rose.width) // 2, top), rose)
    font = ImageFont.truetype(os.path.join(ROOT, 'assets', 'fonts', 'PirataOne-Regular.ttf'), round(short * 0.13))
    d = ImageDraw.Draw(img)
    box = d.textbbox((0, 0), 'SYPH', font=font)
    d.text(((width - (box[2] - box[0])) / 2 - box[0], top + rose.height + short * 0.04 - box[1]), 'SYPH', font=font, fill=GILT)
    return img.quantize(colors=48, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def save(img, *parts):
    path = os.path.join(ROOT, *parts)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path, optimize=True)
    print(os.path.relpath(path, ROOT), img.size, os.path.getsize(path) // 1024, 'KB')


def main():
    save(icon(192, 0.84), 'public', 'icons', 'icon-192.png')
    save(icon(512, 0.84), 'public', 'icons', 'icon-512.png')
    # Maskable: the system may cut it to a circle or a squircle, so everything stays inside the middle 80 percent.
    save(icon(512, 0.68), 'public', 'icons', 'icon-maskable-512.png')
    # iOS rounds the corners itself and fills any transparency with black, so this one is square and opaque.
    save(icon(180, 0.80), 'public', 'icons', 'apple-touch-icon.png')
    with open(os.path.join(ROOT, 'src', 'utils', 'iosScreens.json'), encoding='utf-8') as handle:
        screens = json.load(handle)
    keep = set()
    for screen in screens:
        name = screen['name'] + '.png'
        keep.add(name)
        save(splash(screen['width'] * screen['ratio'], screen['height'] * screen['ratio']), 'public', 'splash', name)
    folder = os.path.join(ROOT, 'public', 'splash')
    for stale in sorted(set(os.listdir(folder)) - keep):
        os.remove(os.path.join(folder, stale))
        print('removed public/splash/' + stale)


if __name__ == '__main__':
    sys.exit(main())
