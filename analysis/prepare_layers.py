"""Rebuild the model's data layers from the raw source files.

Run from the project folder:  .venv/bin/python analysis/prepare_layers.py

Reads (never changes) data/raw/. Writes:
  public/scenarioA/crime.geojson, crime.csv     one point per H3 cell, no personal fields
  data/processed/street_fronts.geojson          INEGI 2020 street-front survey for the site
  data/processed/crime_by_year_and_group.csv    summary table, small numbers hidden
  data/processed/layer_log.json                 how many records each step kept or dropped
"""
import collections
import csv
import json
import sqlite3
from pathlib import Path

import h3
from pyproj import Transformer
from shapely import wkb
from shapely.geometry import Point, mapping, shape
from shapely.ops import transform
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[1]
RAW_CRIME = ROOT / 'data/raw/fgj/victimasFGJ_acumulado_2024_09.csv'
RAW_FRONTS = ROOT / 'data/raw/inegi_street_fronts/inegi_2020_street_fronts.gpkg'
BOUNDARY = ROOT / 'public/scenarioA/study_boundary.geojson'
PUBLIC = ROOT / 'public/scenarioA'
PROCESSED = ROOT / 'data/processed'

H3_RESOLUTION = 12  # cells about 10 m from centre to corner; hides the exact recorded point
SMALL_NUMBER = 5  # summary counts below this are shown as "<5"

# The same crime types the original 933-record file used, so old and new are comparable.
CRIME_GROUPS = {
    'sexual_harassment': ['ACOSO SEXUAL'],
    'street_robbery': [
        'ROBO A TRANSEUNTE EN VIA PUBLICA CON VIOLENCIA', 'ROBO A TRANSEUNTE EN VIA PUBLICA SIN VIOLENCIA',
        'ROBO A TRANSEUNTE DE CELULAR CON VIOLENCIA', 'ROBO A TRANSEUNTE DE CELULAR SIN VIOLENCIA',
        'ROBO A TRANSEUNTE EN PARQUES Y MERCADOS CON VIOLENCIA',
    ],
    'transit_robbery': [
        'ROBO A PASAJERO A BORDO DE METRO SIN VIOLENCIA', 'ROBO A PASAJERO A BORDO DE METRO CON VIOLENCIA',
        'ROBO A TRANSEUNTE A BORDO DE TAXI PÚBLICO Y PRIVADO CON VIOLENCIA',
        'ROBO A TRANSEUNTE A BORDO DE TAXI PUBLICO Y PRIVADO SIN VIOLENCIA',
        'ROBO A TRANSEUNTE CONDUCTOR DE TAXI PUBLICO Y PRIVADO CON VIOLENCIA',
        'ROBO A PASAJERO A BORDO DE TRANSPORTE PÚBLICO CON VIOLENCIA',
        'ROBO A PASAJERO A BORDO DE TRANSPORTE PÚBLICO SIN VIOLENCIA',
        'ROBO A PASAJERO A BORDO DE PESERO COLECTIVO CON VIOLENCIA', 'ROBO A PASAJERO EN RTP CON VIOLENCIA',
        'ROBO A PASAJERO A BORDO DE METROBUS SIN VIOLENCIA',
    ],
    'threats': ['AMENAZAS', 'INTIMIDACION'],
    'violence': [
        'LESIONES INTENCIONALES POR GOLPES', 'LESIONES INTENCIONALES POR ARMA DE FUEGO',
        'LESIONES INTENCIONALES POR ARMA BLANCA', 'LESIONES INTENCIONALES', 'HOMICIDIO POR ARMA DE FUEGO',
        'HOMICIDIO POR GOLPES', 'HOMICIDIO POR ARMA BLANCA',
    ],
}
GROUP_OF = {crime: group for group, crimes in CRIME_GROUPS.items() for crime in crimes}

FRONT_FIELDS = {  # INEGI code -> plain name
    'ALUMPUB': 'public_lighting', 'PUESTOSF': 'semi_fixed_stalls', 'PUESTOAM': 'mobile_vendors',
    'ARBOLES': 'trees', 'RAMPAS': 'ramps', 'BANQUETA': 'sidewalk', 'PASOPEAT': 'pedestrian_crossing',
    'SEMAPEAT': 'pedestrian_signal', 'TRANSCOL': 'public_transport',
}


def load_boundary():
    return shape(json.loads(BOUNDARY.read_text())['features'][0]['geometry'])


def select_crime(rows, boundary):
    """Keep rows inside the site whose crime type is in CRIME_GROUPS."""
    west, south, east, north = boundary.bounds
    contains = prep(boundary).contains
    log = collections.Counter()
    other_types = collections.Counter()
    kept = []
    for row in rows:
        log['rows_read'] += 1
        try:
            lat, lon = float(row['latitud']), float(row['longitud'])
        except (TypeError, ValueError):
            log['dropped_no_location'] += 1
            continue
        if not (west <= lon <= east and south <= lat <= north) or not contains(Point(lon, lat)):
            log['dropped_outside_site'] += 1
            continue
        log['inside_site_all_types'] += 1
        group = GROUP_OF.get(row['delito'])
        if group is None:
            other_types[row['delito']] += 1
            continue
        log['kept'] += 1
        kept.append({'lat': lat, 'lon': lon, 'group': group, 'year': row['anio_inicio'],
                     'event': (lat, lon, row['fecha_hecho'], row['hora_hecho'], row['delito'])})
    log['kept_distinct_events'] = len({k['event'] for k in kept})
    return kept, log, other_types


def crime_cells(kept):
    counts = collections.Counter(h3.latlng_to_cell(k['lat'], k['lon'], H3_RESOLUTION) for k in kept)
    return [(cell, *h3.cell_to_latlng(cell), n) for cell, n in sorted(counts.items())]


def write_crime(cells, kept):
    features = [{'type': 'Feature', 'properties': {'h3': cell, 'records': n},
                 'geometry': {'type': 'Point', 'coordinates': [round(lon, 6), round(lat, 6)]}}
                for cell, lat, lon, n in cells]
    head = '{"type":"FeatureCollection","name":"crime_h3_res12","features":[\n'
    (PUBLIC / 'crime.geojson').write_text(head + ',\n'.join(json.dumps(f) for f in features) + '\n]}\n')
    with open(PUBLIC / 'crime.csv', 'w', newline='') as f:
        writer = csv.writer(f, lineterminator='\n')
        writer.writerow(['h3', 'latitude', 'longitude', 'records'])
        writer.writerows((c, round(lat, 6), round(lon, 6), n) for c, lat, lon, n in cells)

    table = collections.Counter((k['year'], k['group']) for k in kept)
    with open(PROCESSED / 'crime_by_year_and_group.csv', 'w', newline='') as f:
        writer = csv.writer(f, lineterminator='\n')
        writer.writerow(['year_case_opened', *CRIME_GROUPS])
        for year in sorted({k['year'] for k in kept}):
            writer.writerow([year, *(n if (n := table[year, g]) == 0 or n >= SMALL_NUMBER
                                     else f'<{SMALL_NUMBER}' for g in CRIME_GROUPS)])


def read_gpkg_geometry(blob):
    envelope = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}[(blob[3] >> 1) & 7]
    return wkb.loads(bytes(blob[8 + envelope:]))


def street_fronts(boundary):
    to_metres = Transformer.from_crs(4326, 6372, always_xy=True).transform
    to_degrees = Transformer.from_crs(6372, 4326, always_xy=True).transform
    site = transform(to_metres, boundary)
    db = sqlite3.connect(f'file:{RAW_FRONTS}?mode=ro&immutable=1', uri=True)
    fields = ', '.join(f'"{code}"' for code in FRONT_FIELDS)
    features = []
    for geom, street, year, *values in db.execute(
            f'select geom, "NOMVIAL", "FECHA_CEU", {fields} from semifixed__street_vendor_stalls'):
        line = read_gpkg_geometry(geom)
        if not line.intersects(site):
            continue
        # 1 = present, 3 = absent; anything else means INEGI did not survey this front.
        properties = {name: {'1': True, '3': False}.get(str(v)) for name, v in zip(FRONT_FIELDS.values(), values)}
        geometry = json.loads(json.dumps(mapping(transform(to_degrees, line))),
                              parse_float=lambda x: round(float(x), 6))
        features.append({'type': 'Feature', 'geometry': geometry,
                         'properties': {'street': street, 'survey_year': year, **properties}})
    return features


def main():
    PROCESSED.mkdir(parents=True, exist_ok=True)
    boundary = load_boundary()
    with open(RAW_CRIME, encoding='utf-8-sig', newline='') as f:
        kept, log, other_types = select_crime(csv.DictReader(f), boundary)
    cells = crime_cells(kept)
    write_crime(cells, kept)

    fronts = street_fronts(boundary)
    (PROCESSED / 'street_fronts.geojson').write_text(
        '{"type":"FeatureCollection","name":"inegi_2020_street_fronts","features":[\n'
        + ',\n'.join(json.dumps(f, ensure_ascii=False) for f in fronts) + '\n]}\n')
    summary = {
        'crime': {**log, 'h3_cells': len(cells), 'years_case_opened': sorted({k['year'] for k in kept}),
                  'largest_types_inside_site_not_used': dict(other_types.most_common(15))},
        'street_fronts': {'touching_site': len(fronts),
                          'surveyed': sum(f['properties']['public_lighting'] is not None for f in fronts),
                          **{name: sum(f['properties'][name] is True for f in fronts)
                             for name in FRONT_FIELDS.values()}},
    }
    (PROCESSED / 'layer_log.json').write_text(json.dumps(summary, indent=2, ensure_ascii=False) + '\n')
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == '__main__':
    main()
