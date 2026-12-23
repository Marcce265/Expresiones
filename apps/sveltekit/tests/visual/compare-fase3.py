"""Une cada captura de la fase 3 con su original (izquierda: original, derecha: la tienda nueva).
Uso: python tests/visual/compare-fase3.py [carpeta-de-originales]  ->  tests/visual/fase3/comparativas/<ancho>-<NN>.png"""
import glob, os, re, sys
from pathlib import Path
from PIL import Image

ORIGINAL = Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else (
    Path.home() / 'Documentos' / 'ExpresionesBo - Reconstruida' / 'Capturas' / 'Original' / 'tienda'
)
if not ORIGINAL.is_dir():
    sys.exit(f'Indica la carpeta de capturas originales. No se encontró {ORIGINAL}')
compared = 0
OUT = os.path.join('tests', 'visual', 'fase3')
os.makedirs(os.path.join(OUT, 'comparativas'), exist_ok=True)
for path in sorted(glob.glob(os.path.join(OUT, '*.png'))):
    name = os.path.basename(path)
    m = re.match(r'(\d+x\d+)-(\d\d)-(.+)\.png$', name)
    if not m:
        continue
    size, number = m.group(1), m.group(2)
    originals = glob.glob(os.path.join(ORIGINAL, size, f'{number}-*.png'))
    if not originals:
        continue
    left, right = Image.open(originals[0]).convert('RGB'), Image.open(path).convert('RGB')
    canvas = Image.new('RGB', (left.width + right.width + 12, max(left.height, right.height)), (40, 40, 40))
    canvas.paste(left, (0, 0))
    canvas.paste(right, (left.width + 12, 0))
    canvas.save(os.path.join(OUT, 'comparativas', f'{size}-{number}.png'))
    compared += 1
if not compared:
    sys.exit('No se encontraron pares de capturas del mismo tamaño y número.')
print(f'Comparativas guardadas: {compared}')
