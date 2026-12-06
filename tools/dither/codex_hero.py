"""Render an open codex as a grayscale light map, then dither it in Blue Codex colors.

Usage: python codex_hero.py OUT_DIR
Writes hero-gray.png (source) and hero-codex.png (dithered, 3 tones).
"""
import sys, zlib, struct
import numpy as np

W, H = 720, 480          # render size; dither pixels are upscaled x2 later
rng = np.random.default_rng(7)


def write_png(path, rgb):
    h, w, _ = rgb.shape
    raw = b''.join(b'\x00' + rgb[y].astype(np.uint8).tobytes() for y in range(h))
    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    open(path, 'wb').write(png)


ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
cx, cy = W * 0.5, H * 0.58

# --- background: soft glow behind the book and light rays fanning upward
r = np.hypot(xs - cx, (ys - cy) * 1.25)
img = 0.22 * np.exp(-(r / 200.0) ** 2)
ang = np.arctan2(ys - cy, xs - cx)
up = np.clip(-(ys - cy) / H, 0, 1)
rays = np.zeros_like(img)
for k in range(46):
    a = -np.pi + (k + 0.5) / 46 * np.pi + rng.normal(0, 0.01)
    width = rng.uniform(0.004, 0.014)
    strength = rng.uniform(0.15, 0.5)
    rays += strength * np.exp(-((ang - a) / width) ** 2)
img += rays * np.clip(1 - r / 340.0, 0, 1) * (up > 0) * 0.55

# --- book: points sampled on two curved pages, projected, z-buffered
NU, NV = 900, 700
u = np.linspace(0, 1, NU, dtype=np.float32)[:, None]        # spine -> outer edge
v = np.linspace(0, 1, NV, dtype=np.float32)[None, :]        # near -> far
lift = 0.22 * np.clip(np.sin(np.pi * np.clip(u * 1.05, 0, 1)), 0, 1) ** 0.8 * (1 - 0.35 * u)  # pages arch up
sag = 0.04 * (1 - u)                                        # dip into the gutter
light = np.array([-0.45, 0.75, 0.5]); light /= np.linalg.norm(light)

zbuf = np.full((H, W), np.inf, dtype=np.float32)
book = np.full((H, W), np.nan, dtype=np.float32)

def project(X, Y, Z):
    # camera looking down at ~35 degrees
    t = np.deg2rad(35)
    yv = Y * np.cos(t) - Z * np.sin(t)
    zv = Y * np.sin(t) + Z * np.cos(t)
    sx = cx + X * 255
    sy = cy + 30 - zv * 255
    return sx, sy, -yv

for side in (-1, 1):
    X = side * (0.02 + u * 0.95) * np.ones_like(v)
    Y = (v - 0.5) * 0.9 * np.ones_like(u)
    Z = (lift - sag) * np.ones_like(v)
    # normal from finite differences along u
    dZ = np.gradient(Z[:, 0]) / np.gradient(X[:, 0])
    n = np.stack([-dZ, np.zeros_like(dZ), np.ones_like(dZ)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    shade = np.clip(n @ light, 0, 1)[:, None] * np.ones_like(v)
    val = 0.5 + 0.4 * shade
    # gutter shadow
    val *= 0.45 + 0.55 * np.clip(u / 0.12, 0, 1)
    # text lines
    uu, vv = u * np.ones_like(v), v * np.ones_like(u)
    line = (np.mod(vv * 26, 1) < 0.36) & (uu > 0.1) & (uu < 0.88) & (vv > 0.1) & (vv < 0.9)
    row = np.floor(vv * 26).astype(int)
    short = (row % 5 == 4) & (uu > 0.55)
    val = np.where(line & ~short, val * 0.42, val)
    # the glossed line: one row on the right page, brighter
    if side == 1:
        gl = (row == 11) & (np.mod(vv * 26, 1) < 0.6) & (uu > 0.12) & (uu < 0.8)
        val = np.where(gl, 1.25, val)
    sx, sy, d = project(X, Y, Z)
    ix, iy = sx.astype(int).ravel(), sy.astype(int).ravel()
    ok = (ix >= 0) & (ix < W) & (iy >= 0) & (iy < H)
    ix, iy, dd, vals = ix[ok], iy[ok], d.ravel()[ok], val.ravel()[ok]
    order = np.argsort(-dd)                       # far first, near overwrites
    for a in (0, 1):
        for b in (0, 1):
            book[np.clip(iy[order] + a, 0, H - 1), np.clip(ix[order] + b, 0, W - 1)] = vals[order]

# page block edges under each page: thin stacked lines
for k in range(9):
    for side in (-1, 1):
        X = side * (0.02 + u[:, 0] * 0.95)
        Z = (lift[:, 0] - sag[:, 0]) - 0.012 * (k + 1)
        sx, sy, _ = project(X, np.full_like(X, -0.45), Z)
        ix, iy = sx.astype(int), sy.astype(int)
        ok = (ix >= 0) & (ix < W) & (iy >= 0) & (iy < H)
        book[iy[ok], ix[ok]] = 0.62 - 0.05 * k

mask = ~np.isnan(book)
img = np.where(mask, book, img)
img = np.clip(img, 0, 1.3)

# brand diamond floating above the spine
dx, dy = np.abs(xs - cx) / 22.0, np.abs(ys - (cy - 175)) / 36.0
img = np.where(dx + dy < 1, 1.2, img)
img = np.where((np.abs(xs - cx) < 1.2) & (np.abs(ys - (cy - 175)) > 44) & (np.abs(ys - (cy - 175)) < 60), 1.0, img)
img = np.where((np.abs(ys - (cy - 175)) < 1.2) & (np.abs(xs - cx) > 30) & (np.abs(xs - cx) < 44), 1.0, img)
img = np.clip(img, 0, 1.3)

# --- dither: 3 tones (deep blue, lapis, gold) with an 8x8 Bayer matrix
def bayer(n):
    m = np.array([[0, 2], [3, 1]])
    while m.shape[0] < n:
        m = np.block([[4 * m, 4 * m + 2], [4 * m + 3, 4 * m + 1]])
    return (m + 0.5) / m.size

B = np.tile(bayer(8), (H // 8 + 1, W // 8 + 1))[:H, :W]
L = np.clip(img, 0, 1) ** 0.9
idx = np.where(L < 0.5, (L * 2 > B).astype(int), 1 + ((L - 0.5) * 2 > B).astype(int))
pal = np.array([[0x0e, 0x15, 0x30], [0x7f, 0x8f, 0xd6], [0xd9, 0xae, 0x55]])
rgb = pal[idx]
rgb = rgb.repeat(2, 0).repeat(2, 1)

out = sys.argv[1]
write_png(out + '/hero-gray.png', (np.clip(img, 0, 1) * 255)[..., None].repeat(3, -1))
write_png(out + '/hero-codex.png', rgb)
print('ok', rgb.shape)
