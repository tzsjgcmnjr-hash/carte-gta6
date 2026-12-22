#!/usr/bin/env python3
"""Efface les traînées des autoroutes (zooms 3 à 5, jour et nuit), directement dans le clone source.
   python3 outils/routes.py source      (une seule fois, avant construire.py --carte)
Demande : pip install pillow opencv-python-headless numpy"""
import os, sys, functools
from multiprocessing import Pool
import cv2, numpy as np
from PIL import Image
cv2.setNumThreads(1)
T = os.path.join(sys.argv[1], 'public/tiles'); M = 24
SORTIE = os.path.join(sys.argv[1], 'propre')
COUL = {'day': (246, 200, 108), 'night': (208, 152, 68)}

@functools.lru_cache(60)
def lire(st, z, r, c):
    p = f'{T}/{st}/{z}/{z},{r},{c}.webp'
    return np.asarray(Image.open(p).convert('RGB')) if os.path.exists(p) else np.zeros((1024, 1024, 3), np.uint8)

def tuile(a):
    z, r, c = a
    n = lire('night', z, r, c)
    def orange(i):
        i = i.astype(np.int16); return ((i[..., 0] > 135) & (i[..., 0] - i[..., 2] > 55)).astype(np.uint8)
    if orange(n).sum() < 40: return 0
    g = np.zeros((1024 + 2 * M, 1024 + 2 * M, 3), np.uint8); g[M:-M, M:-M] = n      # marge prise chez les voisines
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if not (dr or dc): continue
            v = lire('night', z, r + dr, c + dc)
            sy, dy = {-1: (slice(-M, None), slice(0, M)), 0: (slice(None), slice(M, -M)), 1: (slice(0, M), slice(-M, None))}[dr]
            sx, dx = {-1: (slice(-M, None), slice(0, M)), 0: (slice(None), slice(M, -M)), 1: (slice(0, M), slice(-M, None))}[dc]
            g[dy, dx] = v[sy, sx]
    o = orange(g); i = g.astype(np.int16)
    bord = (i[..., 2] > 112) & (i[..., 2] > i[..., 0] + 12)                             # liseré clair : à garder
    k = {5: 13, 4: 7, 3: 3}[z]
    m = cv2.morphologyEx(o, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    m[bord] = 0
    nb, lab, st, _ = cv2.connectedComponentsWithStats(1 - m, connectivity=4)            # petits trous restants
    petit = st[:, 4] < {5: 260, 4: 60, 3: 14}[z]; m[petit[lab]] = 1
    m = cv2.medianBlur(m * 255, 7 if z == 5 else 3) if z > 3 else m * 255
    m = np.maximum(m, o * 255) if z < 5 else m
    a = ((cv2.GaussianBlur(m, (3, 3), 0) if z > 3 else m)[M:-M, M:-M, None].astype(np.float32)) / 255
    for s, col in COUL.items():
        src = lire(s, z, r, c).astype(np.float32)
        out = (src * (1 - a) + np.array(col, np.float32) * a + .5).astype(np.uint8)
        os.makedirs(f'{SORTIE}/{s}/{z}', exist_ok=True)
        Image.fromarray(out).save(f'{SORTIE}/{s}/{z}/{z},{r},{c}.webp', quality=82, method=3)
    return 1

if __name__ == '__main__':
    L = [(z, *map(int, f[:-5].split(',')[1:])) for z in (3, 4, 5) for f in os.listdir(f'{T}/night/{z}')]
    if len(sys.argv) > 2: L = [tuple(map(int, a.split(','))) for a in sys.argv[2:]]
    with Pool(2) as p: print(sum(p.imap_unordered(tuile, sorted(L), 16)), 'tuiles nettoyées')
