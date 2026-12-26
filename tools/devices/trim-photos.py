#!/usr/bin/env python3
"""Makes a copy of the device photos that is ready for tools/package.mjs --photos.

A reflection or shadow under a device makes it float above whatever a layout
stands it on, so each photo ends where the device itself does. Only needed when
the photos change. Needs Pillow (pip install pillow).

  python3 tools/devices/trim-photos.py <folder with pictures.json> <new folder>
"""
import json
import pathlib
import shutil
import sys

from PIL import Image

SOLID = 230   # alpha from which a pixel is the device and not its shadow
SOFT = 12     # alpha below which a pixel can't be seen
WORTH = 0.02  # the share of the height a shadow must take up to be cut off

# Cut out badly: these keep their drawing.
SKIP = {'konami-turbografx-16-mini-pc-engine-mini'}


def bottom(alpha, level):
    box = alpha.point(lambda a: 255 if a >= level else 0).getbbox()
    return box[3] if box else alpha.height


def main():
    source, target = (pathlib.Path(p) for p in sys.argv[1:3])
    if target.exists():
        sys.exit(f'{target} already exists')
    (target / 'photos').mkdir(parents=True)
    pictures, sizes, trimmed = {}, {}, 0
    for id_, picture in json.loads((source / 'pictures.json').read_text(encoding='utf-8')).items():
        if picture['kind'] != 'photo' or id_ in SKIP:
            continue
        path = source / picture['file']
        copy = target / 'photos' / f'{id_}.webp'
        with Image.open(path) as image:
            size = image.size
            cut = image.height
            if picture['background'] == 'transparent':
                alpha = image.convert('RGBA').getchannel('A')
                solid = bottom(alpha, SOLID)
                if bottom(alpha, SOFT) - solid > WORTH * image.height:
                    cut = solid
            if cut < image.height:
                image.convert('RGBA').crop((0, 0, image.width, cut)).save(copy, quality=90, method=4)
                size = (image.width, cut)
                trimmed += 1
            else:
                shutil.copyfile(path, copy)
        pictures[id_] = {**picture, 'file': f'photos/{id_}.webp'}
        sizes[id_] = {'width': size[0], 'height': size[1]}
    (target / 'pictures.json').write_text(json.dumps(pictures, indent=1, ensure_ascii=False), encoding='utf-8')
    (target / 'photos' / 'metadata.json').write_text(json.dumps(sizes), encoding='utf-8')
    print(f'{len(pictures)} photos, {trimmed} trimmed')


if __name__ == '__main__':
    main()
