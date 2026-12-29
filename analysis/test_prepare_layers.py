import json

from shapely.geometry import Point, box

import prepare_layers as p

SITE = box(-99.19, 19.40, -99.18, 19.41)


def row(**changes):
    return {'latitud': '19.405', 'longitud': '-99.185', 'delito': 'AMENAZAS', 'anio_inicio': '2020',
            'fecha_hecho': '2020-01-01', 'hora_hecho': '10:00:00', 'sexo': 'Femenino', 'edad': '30', **changes}


def test_select_crime_keeps_only_listed_types_inside_the_site():
    rows = [row(), row(), row(latitud='19.5'), row(latitud='NA'), row(delito='FRAUDE')]
    kept, log, other = p.select_crime(rows, SITE)
    assert len(kept) == 2
    assert log['kept_distinct_events'] == 1
    assert (log['dropped_outside_site'], log['dropped_no_location']) == (1, 1)
    assert other == {'FRAUDE': 1}


def test_cells_keep_the_total_and_stay_close_to_the_records():
    kept, _, _ = p.select_crime([row(), row(latitud='19.4051')], SITE)
    cells = p.crime_cells(kept)
    assert sum(n for *_, n in cells) == 2
    for _, lat, lon, _ in cells:
        assert Point(lon, lat).distance(Point(-99.185, 19.405)) < 0.0003


def test_published_crime_layer_has_no_personal_fields():
    features = json.loads((p.PUBLIC / 'crime.geojson').read_text())['features']
    assert features
    assert all(set(f['properties']) == {'h3', 'records'} for f in features)


def test_model_layers_are_in_tacubaya():
    """Guards against leftover files from other cities."""
    for path in (p.ROOT / 'public').glob('scenario[AB]/*.geojson'):
        for feature in json.loads(path.read_text())['features']:
            geometry = p.shape(feature['geometry'])
            if geometry.is_empty:
                continue
            west, south, east, north = geometry.bounds
            assert -99.5 < west and east < -98.9 and 19.1 < south and north < 19.8, path.name
