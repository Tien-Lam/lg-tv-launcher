#!/usr/bin/env python3
"""Turns the collected SVG logos into tools/devices/logos.json.

Each logo becomes one path in one colour, cropped to its edges, so a layout can
recolour it and size it without guessing at the margins. Only needed when a logo
is added or replaced. Needs fontTools (pip install fonttools).

  python3 tools/devices/import-logos.py <folder of .svg files> <simple-icons icons folder>
"""
import json
import math
import pathlib
import re
import sys

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib import SVGPath

# These have several colours or a restrictive licence in the collected set, so
# the plain CC0 version from Simple Icons is used instead.
SIMPLE_ICONS = {
    'amazon-fire-tv': 'amazonfiretv', 'android': 'android', 'apple': 'apple', 'google': 'google',
    'microsoft': 'microsoft', 'microsoft-windows': 'windows', 'nintendo': 'nintendo',
    'nintendo-switch-1': 'nintendoswitch', 'nvidia': 'nvidia', 'playstation': 'playstation',
    'sky': 'sky', 'steam': 'steam', 'ubuntu': 'ubuntu', 'walmart': 'walmart', 'xbox': 'xbox',
}
SIZE = 100  # the longer side, so that one decimal place is enough


def convert(svg):
    svg = re.sub(r'<metadata>.*?</metadata>', '', svg, flags=re.S)
    # The few transforms in the set move a whole logo, which the crop undoes.
    svg = re.sub(r' transform="[^"]*"', '', svg)
    svg = re.sub(r'<(circle|path) [^>]*fill="none"[^>]*/>', '', svg)
    svg = svg.replace('<path d="M0 0h833.44v468.75H0z"/>', '')  # GoPro's black background
    drawing = RecordingPen()
    SVGPath.fromstring(svg.encode()).draw(drawing)
    bounds = BoundsPen(None)
    drawing.replay(bounds)
    left, top, right, bottom = bounds.bounds
    scale = SIZE / max(right - left, bottom - top)
    path = SVGPathPen(None, ntos=lambda n: ('%.2f' % n).rstrip('0').rstrip('.').replace('-0.', '-.') or '0')
    drawing.replay(TransformPen(path, (scale, 0, 0, scale, -left * scale, -top * scale)))
    return {
        'path': path.getCommands(),
        'viewBox': [0, 0, math.ceil((right - left) * scale * 10) / 10, math.ceil((bottom - top) * scale * 10) / 10],
    }


def main():
    collected, simple = (pathlib.Path(p) for p in sys.argv[1:3])
    logos = {}
    for file in sorted(collected.glob('*.svg')):
        slug = file.stem
        source = simple / (SIMPLE_ICONS[slug] + '.svg') if slug in SIMPLE_ICONS else file
        logos[slug] = convert(source.read_text(encoding='utf-8'))
    out = pathlib.Path(__file__).with_name('logos.json')
    out.write_text('{\n' + ',\n'.join(json.dumps(k) + ': ' + json.dumps(v) for k, v in logos.items()) + '\n}\n')
    print(len(logos), 'logos,', out.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
