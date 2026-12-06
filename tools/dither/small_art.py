"""Small dithered scenes for Blue Codex screens. Usage: python small_art.py OUT_DIR"""
import sys, zlib, struct
import numpy as np

def write_png(path, rgb):
    h, w, _ = rgb.shape
    raw = b''.join(b'\x00' + rgb[y].astype(np.uint8).tobytes() for y in range(h))
    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    open(path, 'wb').write(png)

def bayer(n=8):
    m = np.array([[0, 2], [3, 1]])
    while m.shape[0] < n:
        m = np.block([[4 * m, 4 * m + 2], [4 * m + 3, 4 * m + 1]])
    return (m + 0.5) / m.size

FIELD = [0x12, 0x1c, 0x66]; NIGHT = [0x0e, 0x15, 0x30]; LAPIS = [0x7f, 0x8f, 0xd6]; GOLD = [0xd9, 0xae, 0x55]

def dither(L, ground=FIELD):
    H, W = L.shape
    B = np.tile(bayer(), (H // 8 + 1, W // 8 + 1))[:H, :W]
    L = np.clip(L, 0, 1)
    idx = np.where(L < 0.5, (L * 2 > B).astype(int), 1 + ((L - 0.5) * 2 > B).astype(int))
    return np.array([ground, LAPIS, GOLD])[idx]

def grid(W, H):
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    return x / W, y / H

def gem(W=200, H=200):
    # a faceted crystal (the "story stone") with rays
    x, y = grid(W, H)
    cx, cy = 0.5, 0.52
    ang = np.arctan2(y - cy, x - cx); r = np.hypot(x - cx, y - cy)
    L = 0.12 + 0.35 * np.exp(-r ** 2 / 0.06)
    L += 0.35 * np.clip(np.cos(ang * 12), 0, 1) ** 16 * np.clip(0.5 - r, 0, 1) * 2
    # hexagonal crystal: |x| scaled + |y|
    dx, dy = (x - cx) / 0.17, (y - cy) / 0.3
    inside = (np.abs(dx) < 1) & (np.abs(dy) + 0.5 * np.abs(dx) < 1)
    facet = np.where(dx < 0, 0.62, 0.9) - 0.25 * (dy > 0.25)
    facet = np.where((np.abs(dx) < 0.08), 1.1, facet)  # bright ridge
    L = np.where(inside, facet, L)
    return L

def scenes(W=160, H=160):
    x, y = grid(W, H)
    out = {}
    # read: stacked pages
    L = 0.3 * np.exp(-((x - 0.5) ** 2 + (y - 0.45) ** 2) / 0.12)
    for k in range(3):
        ox, oy = 0.2 + k * 0.08, 0.18 + k * 0.08
        m = (x > ox) & (x < ox + 0.5) & (y > oy) & (y < oy + 0.62)
        L = np.where(m, 0.55 + k * 0.1, L)
        if k == 2:
            t = (x > ox + 0.06) & (x < ox + 0.44) & (y > oy + 0.08) & (((y - oy) * 18) % 1.5 < 0.5) & m
            L = np.where(t, 0.25, L)
    out['read'] = L
    # remember: constellation
    pts = [(0.3, 0.3), (0.68, 0.24), (0.5, 0.55), (0.25, 0.72), (0.76, 0.7)]
    L = 0.15 * (1 - y)
    def seg(a, b):
        ax, ay = a; bx, by = b; dx, dy = bx - ax, by - ay
        t = np.clip(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1)
        return np.hypot(x - ax - t * dx, y - ay - t * dy)
    for i, j in [(0, 1), (0, 2), (1, 2), (2, 3), (2, 4), (3, 4)]:
        L = np.maximum(L, 0.5 * (seg(pts[i], pts[j]) < 0.008))
    for a, b in pts:
        d2 = (x - a) ** 2 + (y - b) ** 2
        L = np.maximum(L, np.maximum(1.05 * np.exp(-d2 / 0.004), 0.45 * np.exp(-d2 / 0.03)))
    out['remember'] = L
    # gloss: text lines with one gold line and the diamond
    L = 0.08 + 0.25 * np.exp(-((x - 0.5) ** 2 + (y - 0.5) ** 2) / 0.1)
    for r in range(7):
        yy = 0.28 + r * 0.095; ln = 0.62 if r == 3 else 0.4 + ((r * 37) % 5) * 0.06
        m = (np.abs(y - yy) < 0.018) & (x > 0.18) & (x < 0.18 + ln)
        L = np.where(m, 1.05 if r == 3 else 0.5, L)
    L = np.where(np.abs(x - 0.82) / 0.06 + np.abs(y - 0.12) / 0.09 < 1, 1.05, L)
    out['gloss'] = L
    # persona-like second game cover: a mask/moon crescent (generic)
    r1 = np.hypot(x - 0.5, y - 0.5); r2 = np.hypot(x - 0.6, y - 0.42)
    L = 0.1 + 0.2 * np.exp(-r1 ** 2 / 0.08)
    L = np.where((r1 < 0.3) & (r2 > 0.26), 0.55 + 0.45 * (0.3 - r1) / 0.3 + 0.3 * (x < 0.45), L)
    out['moon'] = L
    return out

out = sys.argv[1]
for name, L in scenes().items():
    write_png(f'{out}/art-{name}.png', dither(L))
write_png(f'{out}/art-gem.png', dither(gem()))
print('ok')
