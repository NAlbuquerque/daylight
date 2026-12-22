"""Build the compact radar backdrop from public-domain Natural Earth 1:10m data.
Run with Python 3, pyshp and shapely. No runtime GIS dependency on the Pi.
"""
import json
import math
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlretrieve

import shapefile
from shapely.geometry import box, shape
from shapely.ops import transform

extent = box(-134, 16, -57, 56)


def records(group, name):
    with TemporaryDirectory() as directory:
        file = Path(directory) / f"ne_10m_{name}.zip"
        urlretrieve(f"https://naturalearth.s3.amazonaws.com/10m_{group}/{file.name}", file)
        with shapefile.Reader(str(file)) as reader:
            for feature in reader.iterShapeRecords():
                if not feature.shape.shapeType:
                    continue
                geometry = shape(feature.shape.__geo_interface__)
                if extent.intersects(geometry):
                    yield geometry.intersection(extent), feature.record


def project(lon, lat):
    # Web Mercator, in 250-meter units, y increasing down the screen.
    scale = 6378137 / 250
    return scale * math.radians(lon), -scale * math.asinh(math.tan(math.radians(lat)))


def parts(geometry):
    if hasattr(geometry, "geoms"):
        for child in geometry.geoms:
            yield from parts(child)
    elif geometry.length > 12:
        yield geometry


def layer(*sources):
    paths = {}
    for group, name in sources:
        for geometry, _ in records(group, name):
            for part in parts(transform(project, geometry).simplify(1.8)):
                left, top, right, bottom = part.bounds
                for x in range(math.floor(left / 1600), math.floor(right / 1600) + 1):
                    for y in range(math.floor(top / 1600), math.floor(bottom / 1600) + 1):
                        tile = box(x * 1600, y * 1600, (x + 1) * 1600, (y + 1) * 1600)
                        for piece in parts(part.intersection(tile)):
                            line = getattr(piece, "exterior", piece)
                            path = "M" + " ".join(f"{round(a)},{round(b)}" for a, b in line.coords)
                            paths.setdefault(f"{x},{y}", []).append(path)
    return {key: "".join(value) for key, value in paths.items()}


cities = sorted([(record.pop_max, record.name, *map(round, project(point.x, point.y)))
                 for point, record in records("cultural", "populated_places_simple")], reverse=True)
data = dict(land=layer(("physical", "land")), lakes=layer(("physical", "lakes")),
            borders=layer(("cultural", "admin_1_states_provinces_lines"),
                          ("cultural", "admin_0_boundary_lines_land")),
            cities=[dict(name=name, x=x, y=y) for _, name, x, y in cities])
Path("server/radar-map.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")
