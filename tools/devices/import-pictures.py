#!/usr/bin/env python3
"""Puts a set of device pictures into app/devices/, ready for a TV.

Each device gets its photo. One with no photo, or whose photo has a background
that would show as a box, gets its drawing. Writes photos.json and drawings.json beside
this file and the credits beside the photos; run build.mjs afterwards. Only
needed when pictures change. Needs Pillow (pip install pillow).

  python3 tools/devices/import-pictures.py <folder with pictures.json and drawings/>
"""
import json
import pathlib
import shutil
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent.parent / 'app' / 'devices'

# Looks the same as the originals on a TV, at two thirds of their size. Saving
# from the bare pixels also leaves out whatever else the file carried.
QUALITY = {'quality': 80, 'alpha_quality': 80, 'method': 4}

SOLID = 230   # alpha from which a pixel is the device and not its shadow
SOFT = 12     # alpha below which a pixel can't be seen
WORTH = 0.02  # the share of the height a shadow must take up to be cut off

CREDITS = """The photos in this folder belong to the makers and photographers named below.
They are not covered by any licence of this project. Where a line says there is
no reuse licence, ask the owner before using the photo elsewhere. Each photo was
cut out, resized and compressed for this launcher.

"""


def bottom(alpha, level):
    box = alpha.point(lambda a: 255 if a >= level else 0).getbbox()
    return box[3] if box else alpha.height


def save(source, target, trim):
    """Saves a picture and answers its size. With trim it ends where the device
    does: a shadow or reflection would make it float above what it stands on."""
    with Image.open(source) as opened:
        image = opened.convert('RGBA')
    if trim:
        alpha = image.getchannel('A')
        solid = bottom(alpha, SOLID)
        if bottom(alpha, SOFT) - solid > WORTH * image.height:
            image = image.crop((0, 0, image.width, solid))
    clean = Image.new('RGBA', image.size)
    clean.paste(image)
    clean.save(target, 'WEBP', **QUALITY)
    return image.size


def write(name, parts):
    def lines(value):
        if not isinstance(value, dict):
            return json.dumps(value, ensure_ascii=False)
        rows = ',\n'.join(f'    {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}' for k, v in value.items())
        return f'{{\n{rows}\n  }}'
    body = ',\n'.join(f'  {json.dumps(k)}: {lines(v)}' for k, v in parts.items())
    (HERE / name).write_text(f'{{\n{body}\n}}\n', encoding='utf-8')


def main():
    source = pathlib.Path(sys.argv[1])
    pictures = json.loads((source / 'pictures.json').read_text(encoding='utf-8'))
    drawn = json.loads((source / 'drawings' / 'drawings.json').read_text(encoding='utf-8'))
    names = {d['id']: d['name'] for d in json.loads((HERE / 'devices.json').read_text(encoding='utf-8'))}

    photos = {id_: p for id_, p in pictures.items() if id_ in names
              and p['kind'] == 'photo' and p['background'] == 'transparent'}
    devices = {id_: d for id_, d in drawn['devices'].items() if id_ in names and id_ not in photos}
    unknown, empty = (pathlib.Path(drawn['special'][k]).name for k in ('unknown', 'emptyPort'))
    generic = {unknown, empty} | {pathlib.Path(d['file']).name for d in devices.values() if d['match'] == 'type'}
    files = dict.fromkeys([unknown, empty, *(pathlib.Path(d['file']).name for d in devices.values())])

    for folder in ('photos', 'drawings'):
        shutil.rmtree(OUT / folder, ignore_errors=True)
        (OUT / folder).mkdir()
    with ProcessPoolExecutor() as pool:
        sizes = {id_: pool.submit(save, source / p['file'], OUT / 'photos' / f'{id_}.webp', True)
                 for id_, p in photos.items()}
        for name in files:
            files[name] = pool.submit(save, source / 'drawings' / 'images' / name, OUT / 'drawings' / name, False)

    write('photos.json', {id_: {
        'w': sizes[id_].result()[0], 'h': sizes[id_].result()[1], 'author': p['author'], 'licence': p['licence'],
        'source': p['source'], 'exactModel': p['exactModel'],
    } for id_, p in photos.items()})
    write('drawings.json', {
        'unknown': unknown,
        'emptyPort': empty,
        'files': {name: {'w': done.result()[0], 'h': done.result()[1], **({'generic': True} if name in generic else {})}
                  for name, done in files.items()},
        'devices': {id_: pathlib.Path(d['file']).name for id_, d in devices.items()},
        'sizes': {id_: {'w': size['w'], 'h': size['h']} for id_, d in drawn['devices'].items()
                  if id_ in names and (size := drawn['drawings'][d['drawing']].get('size'))},
    })
    (OUT / 'photos' / 'credits.txt').write_text(CREDITS + '\n'.join(
        f"{id_}.webp: {names[id_]}{'' if p['exactModel'] else ' (shows a similar model)'}\n"
        f"  By {p['author']}. {p['licence']}\n  {p['source']}" for id_, p in photos.items()) + '\n', encoding='utf-8')
    print(f'{len(photos)} photos, {len(files)} drawings for {len(devices)} other devices')


if __name__ == '__main__':
    main()
