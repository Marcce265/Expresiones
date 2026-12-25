"""Añade referencias (colegios, bancos, mercados, restaurantes…) al mapa propio: clave `m`.

    node scripts/calles.mjs                 # antes, las calles
    pip install pyarrow numpy requests
    python3 scripts/lugares.py CARPETA       # --bajar vuelve a pedir los datos

Datos: Overture Maps, tema «places» (licencia CDLA-Permissive 2.0). Solo entran los lugares con
confianza alta y que OpenStreetMap no tenga ya; guarda en CARPETA lo descargado.
"""
import concurrent.futures as futures
import glob
import json
import math
import os
import pickle
import re
import sys
import unicodedata

import numpy as np
import pyarrow.parquet as pq

import edificios as base

KEEP = 520  # medio lado de lo que se guarda, en unidades de ~1,1 m
MOST = 45

# Tipo (letra de `src/lib/checkout/rotulos.ts`) y confianza mínima.
KINDS = {
    ('h', .8): 'hospital outpatient_care_facility emergency_room health_center',
    ('s', .8): 'school elementary_school high_school private_school public_school preschool religious_school college_university library',
    ('c', .8): 'christian_place_of_worship roman_catholic_place_of_worship protestant_place_of_worship',
    ('m', .8): 'grocery_store shopping_mall department_store supermarket farmers_market market',
    ('b', .8): 'bank_or_credit_union bank',
    ('g', .8): 'gas_station',
    ('t', .8): 'bus_station',
    ('p', .8): 'police_station fire_station courthouse',
    ('f', .85): 'pharmacy drugstore',
    ('o', .9): 'hotel hostel museum theatre_venue',
    ('r', .92): 'restaurant peruvian_restaurant chicken_restaurant seafood_restaurant chinese_restaurant pizza_restaurant fast_food_restaurant cafe coffee_shop bakery',
    ('k', .94): 'hardware_store bookstore clothing_store shoe_store electronics_store furniture_store home_goods_store',
}
KIND = {name: (letter, least) for (letter, least), names in KINDS.items() for name in names.split()}
# Los parques no: los de esta fuente a veces están en otra ciudad, y OpenStreetMap ya los trae.
# El nombre manda si contradice la categoría.
SAYS = [
    ('s', r'^(i\.?e\.?p?\.?|colegio|instituci[oó]n educativa|universidad|instituto|academia)\b'),
    ('h', r'^(hospital|cl[ií]nica|policl[ií]nico|posta|centro de salud|essalud)\b'),
    ('c', r'^(iglesia|parroquia|capilla|catedral)\b'),
    ('f', r'^(botica|boticas|farmacia|inkafarma|mifarma)\b'),
    ('p', r'^(comisar[ií]a|municipalidad|bomberos)\b'),
    ('m', r'^(mercado|plaza vea|metro|tottus|makro|mass|real plaza|mall)\b'),
    ('v', r'^(plaza de armas|estadio)\b'),
]
NOISE = re.compile(r'veterinari|automotriz|dental|odonto|https?:|www\.|\.com|@|#|\d{6,}|[|*_~<>{}\[\]=+/\\]|delivery|venta|alquiler|fans', re.I)
RUDE = re.compile(r'\.\.\.|\bmier|\bput[ao]s?\b|carajo|night ?club|prost[ií]b|\bsex|motel', re.I)
LOOSE = re.compile(r'(\s+(de|del|la|las|los|el|y|e|en|con|para|san|santa|nuestra|señora|virgen|n°|nº|no\.))+$', re.I)
PLAIN = {'de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en', 'con'}


def key(text):
    plain = unicodedata.normalize('NFD', text.lower())
    return re.sub(r'[^a-z0-9]', '', plain)


def tidy(name):
    """Nombre corto y sin gritar; `None` si no sirve para ubicarse."""
    text = re.sub(r'\s+', ' ', re.split(r' - | – |,|\(|"|:', name or '')[0]).strip(' .-…')
    text = re.sub(r'^instituci[oó]n educativa( (inicial|privada|particular|p[uú]blica|primaria|secundaria))*', 'I.E.', text, flags=re.I)
    if text.isupper() or text.islower():
        text = ' '.join(w if i and w in PLAIN else w[:1].upper() + w[1:] for i, w in enumerate(text.lower().split(' ')))
        text = re.sub(r'^i\.e\.(p\.)?', lambda m: m[0].upper(), text, flags=re.I)
    if len(text) > 34:
        text = text[:34].rsplit(' ', 1)[0]
    text = LOOSE.sub('', text).strip(' .-&')
    if not 4 <= len(text) or NOISE.search(name or '') or RUDE.search(name or '') or not re.fullmatch(r"[\w .,'’&°ºª\-]+", text) or not re.search(r'[a-zA-Z]{3}', text):
        return None
    # Alfabetos o tipografías decorativas no se leen en el mapa.
    return text if all(ord(c) < 0x250 or c == '’' for c in text) else None


def fetch(job):
    url, groups, spots = job
    file, found = pq.ParquetFile(base.Remote(url)), []
    for group in groups:
        table = file.read_row_group(group, columns=['names', 'taxonomy', 'confidence', 'bbox', 'operating_status'])
        box = table['bbox'].combine_chunks()
        x, y = (np.asarray(box.field(side)).astype(float) for side in ('xmin', 'ymin'))
        for spot, lat, lng in base.touches(spots, x.min(), x.max(), y.min(), y.max()):
            for row in map(int, np.where((abs(x - lng) < base.FETCH) & (abs(y - lat) < base.FETCH))[0]):
                kind = (table['taxonomy'][row].as_py() or {}).get('primary')
                name = (table['names'][row].as_py() or {}).get('primary')
                found.append((spot, name, kind, table['confidence'][row].as_py() or 0, float(x[row]), float(y[row]), None, table['operating_status'][row].as_py()))
    return found


def merge(found):
    near = {}
    for item in found:
        near.setdefault(item[0], []).append(item)
    total = 0
    for path in glob.glob(base.OUT + '*.json'):
        with open(path) as file:
            data = json.load(file)
        lat0, lng0 = data['c']
        ours = [(key(n[0]), n[1], n[2]) for n in data['n']]
        picked = []
        for _, name, kind, sure, lng, lat, _, status in near.get(os.path.basename(path)[:-5], []):
            letter, least = KIND.get(kind, (None, 1))
            for said, pattern in SAYS:
                if re.search(pattern, (name or '').strip(), re.I):
                    letter, least = said, .8
            text = tidy(name) if letter and sure >= least and status in (None, 'open') else None
            x, y = round((lng - lng0) * base.UNIT), round((lat - lat0) * base.UNIT)
            if text and max(abs(x), abs(y)) <= KEEP:
                picked.append((math.hypot(x, y) + (200 if letter in 'kro' else 0) - sure * 40, text, x, y, letter))
        out = []
        for _, text, x, y, letter in sorted(picked):
            mine = key(text)
            # El mismo lugar puede venir dos veces, con el nombre escrito distinto.
            if any((mine in other or other in mine) and math.hypot(x - a, y - b) < 160 for other, a, b in ours if other):
                continue
            ours.append((mine, x, y))
            out.append([text, x, y, letter])
            if len(out) == MOST:
                break
        # OpenStreetMap: nombres largos sin dejar una frase a medias.
        for item in data['n']:
            if item[0].endswith('…') or re.search(r'\s(de|del|la|las|los|el|y)$', item[0], re.I):
                item[0] = LOOSE.sub('', item[0].rstrip('…')).strip(' .-')
        data['n'] = [item for item in data['n'] if len(key(item[0])) > 3 and not RUDE.search(item[0])]
        data['m'] = out
        total += len(out)
        with open(path, 'w') as file:
            json.dump(data, file, ensure_ascii=False, separators=(',', ':'))
    print('referencias:', total)


if __name__ == '__main__':
    folder = sys.argv[1]
    cache = os.path.join(folder, 'lugares.pkl')
    if '--bajar' in sys.argv or not os.path.exists(cache):
        spots = [(os.path.basename(path)[:-5], *json.load(open(path))['c']) for path in glob.glob(base.OUT + '*.json')]
        with futures.ThreadPoolExecutor(3) as pool:
            jobs = [job for group in pool.map(lambda url: base.blocks(url, spots), base.parts('places/place', spots)) for job in group]
        with futures.ProcessPoolExecutor(3) as pool:
            found = [item for group in pool.map(fetch, jobs) for item in group]
        with open(cache, 'wb') as file:
            pickle.dump(found, file)
    with open(cache, 'rb') as file:
        merge(pickle.load(file))
