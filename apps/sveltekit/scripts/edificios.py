"""Añade los edificios al mapa propio: `static/data/calles/<id>.json`, clave `b`.

    node scripts/calles.mjs                 # antes, las calles
    pip install pyarrow numpy requests
    python3 scripts/edificios.py CARPETA     # solo los lugares que aún no los tengan; --todo los rehace

Datos: Overture Maps, que une OpenStreetMap, Google Open Buildings y Microsoft (licencia ODbL).
Solo baja los bloques que tocan alguna agencia (unos 800 MB si son todas) y guarda en CARPETA lo
descargado, por si se quiere cambiar el detalle sin bajarlo otra vez.
"""
import concurrent.futures as futures
import glob
import json
import os
import pickle
import re
import struct
import sys
import time
from urllib.parse import urljoin

import numpy as np
import pyarrow.parquet as pq
import requests

OUT = 'static/data/calles/'
CATALOG = 'https://stac.overturemaps.org/'
AGENT = {'User-Agent': 'store-map-builder/1.0'}
FETCH = 0.0056  # medio lado de lo que se baja, en grados (~620 m)
KEEP = 420  # medio lado de lo que se guarda, en unidades de ~1,1 m
UNIT = 1e5


class Remote:
    """Archivo de internet que se lee por pedazos."""

    closed = False

    def __init__(self, url):
        self.url, self.at, self.web = url, 0, requests.Session()
        self.length = int(self.web.head(url, timeout=30).headers['content-length'])

    def seekable(self): return True
    def readable(self): return True
    def writable(self): return False
    def tell(self): return self.at
    def close(self): self.closed = True
    def flush(self): pass

    def seek(self, offset, whence=0):
        self.at = offset if whence == 0 else self.at + offset if whence == 1 else self.length + offset
        return self.at

    def read(self, count=-1):
        count = self.length - self.at if count is None or count < 0 else min(count, self.length - self.at)
        if count <= 0:
            return b''
        for attempt in range(6):
            try:
                answer = self.web.get(self.url, headers={'Range': f'bytes={self.at}-{self.at + count - 1}'}, timeout=60)
                answer.raise_for_status()
                break
            except requests.RequestException:
                if attempt == 5:
                    raise
                time.sleep(2 + 2 * attempt)
        self.at += count
        return answer.content


def get(url):
    answer = requests.get(url, headers=AGENT, timeout=40)
    answer.raise_for_status()
    return answer.json()


def outer_rings(data):
    """Contorno exterior de un polígono o multipolígono WKB."""
    rings = []

    def shape(at):
        order = '<' if data[at] == 1 else '>'
        kind = struct.unpack_from(order + 'I', data, at + 1)[0] & 0xFF
        count = struct.unpack_from(order + 'I', data, at + 5)[0]
        at += 9
        for index in range(count):
            if kind == 6:
                at = shape(at)
                continue
            size = struct.unpack_from(order + 'I', data, at)[0]
            if index == 0:
                rings.append(np.frombuffer(data, order + 'f8', 2 * size, at + 4).reshape(-1, 2).round(6).tolist())
            at += 4 + 16 * size
        return at

    shape(0)
    return rings


def touches(spots, x0, x1, y0, y1):
    return [s for s in spots if x0 < s[2] + FETCH and x1 > s[2] - FETCH and y0 < s[1] + FETCH and y1 > s[1] - FETCH]


def blocks(url, spots):
    meta = pq.ParquetFile(Remote(url)).metadata
    first = meta.row_group(0)
    index = {first.column(i).path_in_schema: i for i in range(first.num_columns)}
    wanted = []
    for number in range(meta.num_row_groups):
        stat = lambda key: meta.row_group(number).column(index['bbox.' + key]).statistics
        if touches(spots, stat('xmin').min, stat('xmax').max, stat('ymin').min, stat('ymax').max):
            wanted.append(number)
    return [(url, wanted[i:i + 6], spots) for i in range(0, len(wanted), 6)]


def download(job):
    url, numbers, spots = job
    source, found = pq.ParquetFile(Remote(url)), []
    for number in numbers:
        table = source.read_row_group(number, columns=['geometry', 'bbox'])
        box, shapes = table['bbox'].combine_chunks(), table['geometry'].combine_chunks()
        x, y = (np.asarray(box.field(key)).astype(float) for key in ('xmin', 'ymin'))
        for name, lat, lng in touches(spots, x.min(), x.max(), y.min(), y.max()):
            for row in np.where((abs(x - lng) < FETCH) & (abs(y - lat) < FETCH))[0]:
                found.append((name, outer_rings(shapes[int(row)].as_py())))
    return found


def simplify(points, limit=1.3):
    if len(points) < 3:
        return points
    (ax, ay), (bx, by) = points[0], points[-1]
    length, far, index = np.hypot(bx - ax, by - ay), 0, 0
    for i in range(1, len(points) - 1):
        x, y = points[i]
        away = np.hypot(x - ax, y - ay) if length == 0 else abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length
        if away > far:
            far, index = away, i
    if far <= limit:
        return [points[0], points[-1]]
    return simplify(points[:index + 1], limit)[:-1] + simplify(points[index:], limit)


def pack(rings, lat, lng):
    """Cada edificio: primer punto absoluto y el resto como diferencias, sin repetir el de cierre."""
    out = []
    for ring in rings:
        points = [(round((x - lng) * UNIT), round((y - lat) * UNIT)) for x, y in ring]
        cx, cy = sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points)
        if max(abs(cx), abs(cy)) > KEEP:
            continue
        points = simplify(points)[:-1]
        area = abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:] + points[:1]))) / 2
        if len(points) < 3 or area < 18:
            continue
        flat = list(points[0])
        for a, b in zip(points, points[1:]):
            flat += [b[0] - a[0], b[1] - a[1]]
        out.append((cx * cx + cy * cy, flat))
    return [flat for _, flat in sorted(out, key=lambda item: item[0])]


def parts(theme, spots):
    """Archivos de la última edición que tocan alguna agencia."""
    latest = sorted(re.findall(r'\d{4}-\d\d-\d\d\.\d+', json.dumps(get(CATALOG + 'catalog.json'))))[-1]
    page = f'{CATALOG}{latest}/{theme}/collection.json'
    items = [urljoin(page, link['href']) for link in get(page)['links'] if link['rel'] == 'item']
    with futures.ThreadPoolExecutor(12) as pool:
        return [next(iter(item['assets'].values()))['href'] for item in pool.map(get, items)
                if touches(spots, item['bbox'][0], item['bbox'][2], item['bbox'][1], item['bbox'][3])]


def main():
    folder = [a for a in sys.argv[1:] if not a.startswith('--')][0]
    os.makedirs(folder, exist_ok=True)
    cache = os.path.join(folder, 'edificios.pkl')
    files = {os.path.basename(path)[:-5]: path for path in glob.glob(OUT + '*.json')}
    maps = {name: json.load(open(path, encoding='utf-8')) for name, path in files.items()}
    found = pickle.load(open(cache, 'rb')) if os.path.exists(cache) else {}
    spots = [(name, *data['c']) for name, data in maps.items() if tuple(data['c']) != found.get(name, (None,))[0]]
    if '--todo' not in sys.argv:
        spots = [spot for spot in spots if 'b' not in maps[spot[0]]]
    if spots:
        urls = parts('buildings/building', spots)
        with futures.ThreadPoolExecutor(4) as pool:
            jobs = [job for group in pool.map(lambda url: blocks(url, spots), urls) for job in group]
        fresh = {name: ((lat, lng), []) for name, lat, lng in spots}
        with futures.ProcessPoolExecutor(3) as pool:
            for done, result in enumerate(pool.map(download, jobs), 1):
                for name, rings in result:
                    fresh[name][1].extend(rings)
                print(f'{done}/{len(jobs)}', flush=True)
        found.update(fresh)
        pickle.dump(found, open(cache, 'wb'))
    written = 0
    for name, path in files.items():
        data = json.load(open(path, encoding='utf-8'))
        if name in found and tuple(data['c']) == tuple(found[name][0]) and ('b' not in data or '--todo' in sys.argv):
            data['b'] = pack(found[name][1], *data['c'])
            json.dump(data, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
            written += 1
    print(f'listo: {written} lugares con edificios')


if __name__ == '__main__':
    main()
