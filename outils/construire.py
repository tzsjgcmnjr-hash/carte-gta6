#!/usr/bin/env python3
"""Reconstruit donnees/ et carte/ depuis le dépôt Open GTA 6 Map (CC BY 4.0).

  git clone --depth 1 https://github.com/fbritoferreira/gta6 source
  python3 outils/construire.py source            # points seulement
  python3 outils/construire.py source --carte    # points + fond de carte

Les identifiants des points ne changent pas : la progression est conservée.
"""
import json, os, re, struct, sys, collections, datetime
from PIL import Image

SRC = os.path.join(sys.argv[1], 'public')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
lire = lambda n: json.load(open(f'{SRC}/data/{n}.json', encoding='utf-8'))

GROUPES = [
 ('Objets à collectionner', 'card flamingo magazine package treasure doubloon watch waink underwater playlist bookswap clothing scoop loot'),
 ('Armes', 'weapon range'),
 ('Secrets et easter eggs', 'easteregg meteorite bottle mural streetart other'),
 ('Braquages et crime', 'safe store smash bank towatm gang kittylab payday fence'),
 ('Activités', 'stunt bridge knife basejump race drone hoop arcade meditation bret fishing hunting event'),
 ('Véhicules', 'vehicle'),
 ('Lieux', 'safehouse shop food transport civic leisure building hotel nature'),
]
NOMS = {'weapon': 'Armes', 'easteregg': 'Easter eggs', 'other': 'Divers', 'safehouse': 'Planques et garages',
        'streetart': 'Street art Ahol', 'stunt': 'Cascades'}
MASQUES = {'loot', 'scoop'}   # au départ : objets, armes et secrets, sauf ces deux-là (très nombreux)

def dedans(x, y, anneaux):
    r = False
    for a in anneaux:
        for (x1, y1), (x2, y2) in zip(a, a[1:] + a[:1]):
            if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: r = not r
    return r

def points():
    L, fr, C = lire('locations'), lire('l10n-fr'), lire('categories')
    districts = lire('districts'); pins = lire('../icons/pins/index')
    pins = sorted(f[:-5] for f in os.listdir(f'{SRC}/icons/pins') if f.endswith('.webp'))
    kinds = {k['key']: k for k in C['kinds']}
    ici = os.path.join(OUT, 'outils', 'epingles')   # épingles ajoutées pour les catégories qui n'en ont pas
    chemins = {p: f'{SRC}/icons/pins/{p}.webp' for p in pins}
    ajouts = sorted(f[:-4] for f in os.listdir(ici)); pins += ['+' + a for a in ajouts]
    chemins.update({'+' + a: f'{ici}/{a}.png' for a in ajouts})
    souche = lambda i: re.sub(r'-\d+$', '', i)
    maj = {}
    for s in {souche(x['id']) for x in L}:
        maj[s] = collections.Counter(x['kind'] for x in L if souche(x['id']) == s).most_common(1)[0][0]
    pin_kind = {k: (collections.Counter(souche(x['id']) for x in L if x['kind'] == k and souche(x['id']) in pins and maj[souche(x['id'])] == k).most_common(1) or [(None,)])[0][0] for k in kinds}
    pin_kind.update({'card': 'collectible-card', 'weapon': 'weapon-spawn', 'treasure': 'treasure', 'package': 'hidden-package', 'clothing': 'clothing'})
    FIXE = {'cafe-takeout': 'cafe' if 'cafe' in pins else 'street-food', 'parachuting': 'base-jump', 'parking-garage': 'garage',
            'unique-weapon': 'ammu-nation', 'food-and-drink': 'street-food'}
    def pin(x):
        s = souche(x['id'])
        if x['kind'] in ajouts and pin_kind[x['kind']] in (None, 'landmark'): return '+' + x['kind']
        p = FIXE.get(s) or (s if s in pins and maj[s] == x['kind'] else pin_kind[x['kind']])
        return p if p in pins else 'landmark'
    cats, types, idx = [], [], {}
    for g, (gn, ks) in enumerate(GROUPES):
        for k in ks.split():
            pts = [x for x in L if x['kind'] == k]
            if not pts: continue
            c = len(cats)
            cats.append({'k': k, 'n': NOMS.get(k, fr['kinds'].get(k, kinds[k]['name'])), 'g': g, 'c': kinds[k]['colour'],
                         'p': pins.index(collections.Counter(pin(x) for x in pts).most_common(1)[0][0]),
                         'cent': int(bool(kinds[k].get('completion'))), 'on': int(g < 3 and k not in MASQUES),
                         'coche': int(kinds[k]['pinnable'])})
            for t, _ in collections.Counter(x['type'] for x in pts).most_common():
                idx[k, t] = len(types); types.append({'n': fr['types'].get(t, t), 'c': c})
    oublies = {x['kind'] for x in L} - {c['k'] for c in cats}
    assert not oublies, f'catégories nouvelles à classer dans GROUPES : {oublies}'
    zones, out, vus, dbl = [], [], set(), 0
    def zone(x):
        n = x.get('area') or next((d['name'] for d in districts if dedans(x['x'], x['y'], d['rings'])), '')
        if n not in zones: zones.append(n)
        return zones.index(n)
    for x in L:
        cle = (x['kind'], x['x'], x['y'], x['name'])
        if cle in vus: dbl += 1; continue
        vus.add(cle)
        nom = fr['names'].get(x['name'], x['name'])
        desc = fr['items'].get(x['id'], {}).get('d') or x['description']
        if x.get('edition') == 'ultimate': desc = (desc + ' (Édition Ultimate)').strip()
        photo = (x['screenshot'] or '').replace('screenshots/', '')
        out.append([x['id'], idx[x['kind'], x['type']], x['x'], x['y'], nom, desc, zone(x), photo, pins.index(pin(x))])
    os.makedirs(f'{OUT}/donnees', exist_ok=True)
    with open(f'{OUT}/donnees/points.json', 'w', encoding='utf-8') as f:
        f.write('[\n' + ',\n'.join(json.dumps(p, ensure_ascii=False, separators=(',', ':')) for p in out) + '\n]')
    json.dump({'date': datetime.date.today().isoformat(), 'groupes': [g for g, _ in GROUPES], 'cats': cats, 'types': types,
               'zones': zones, 'noms': [[l['name'], l['x'], l['y']] for l in lire('labels')], 'perso': pins.index('+perso')},
              open(f'{OUT}/donnees/catalogue.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    s = Image.new('RGBA', (56 * 10, 64 * -(-len(pins) // 10)))
    for i, p in enumerate(pins): s.paste(Image.open(chemins[p]).convert('RGBA'), (i % 10 * 56, i // 10 * 64))
    s.save(f'{OUT}/donnees/epingles.webp', lossless=True)
    print(len(out), 'points,', dbl, 'doublons retirés,', len(cats), 'catégories')
    for c in cats: print(' ', c['n'], sum(types[p[1]]['c'] == cats.index(c) for p in out), '' if c['on'] else '(masqué)')

def carte():
    """Regroupe les tuiles en paquets : quelques fichiers au lieu de milliers."""
    import shutil
    B = {2: 4, 3: 4, 4: 4, 5: 8}   # tuiles par côté de paquet (idem app.js)
    x0, x1, y0, y1 = 128, 704, 128, 832
    shutil.rmtree(f'{OUT}/carte', ignore_errors=True); liste = {}
    for st, nom in (('day', 'jour'), ('night', 'nuit')):
        lots = collections.defaultdict(dict); os.makedirs(f'{OUT}/carte/{nom}'); total = 0
        for z in range(6):
            u = 256 / 2 ** z
            for f in os.listdir(f'{SRC}/tiles/{st}/{z}'):
                _, r, c = map(int, f[:-5].split(','))
                if (c + 1) * u <= x0 or c * u >= x1 or (r + 1) * u <= y0 or r * u >= y1: continue
                propre = f'{sys.argv[1]}/propre/{st}/{z}/{f}'      # version nettoyée par routes.py
                lots['base' if z < 2 else f'{z}_{r // B[z]}_{c // B[z]}'][f'{z}/{r}/{c}'] = open(propre if os.path.exists(propre) else f'{SRC}/tiles/{st}/{z}/{f}', 'rb').read()
        for n, t in sorted(lots.items()):
            ind, corps, deja = {}, b'', {}
            for k, b in t.items():
                if b not in deja: deja[b] = [len(corps), len(b)]; corps += b
                ind[k] = deja[b]
            e = json.dumps(ind, separators=(',', ':')).encode()
            open(f'{OUT}/carte/{nom}/{n}.bin', 'wb').write(struct.pack('<I', len(e)) + e + corps)
            total += len(corps)
        liste[nom] = {'mo': round(total / 1e6), 'paquets': sorted(lots)}
        print(nom, len(lots), 'paquets,', liste[nom]['mo'], 'Mo')
    json.dump(liste, open(f'{OUT}/carte/liste.json', 'w'))

points()
if '--carte' in sys.argv: carte()
