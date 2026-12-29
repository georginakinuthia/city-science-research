# Data sources and preparation

Rebuild the prepared layers with one command from the project folder:

```bash
.venv/bin/python analysis/prepare_layers.py
```

First-time setup: `python3 -m venv .venv`, then `.venv/bin/pip install -r requirements.txt`.
Raw files stay in `data/raw/`, which Git ignores. Put them there before running.

| Layer | Source | Licence | Used for |
|---|---|---|---|
| `raw/fgj/victimasFGJ_acumulado_2024_09.csv` | Mexico City prosecutor (FGJ), victims in case files, opened 2019 to September 2024, `archivo.datos.cdmx.gob.mx` | CC BY 4.0 as reported by the project owner; [UNKNOWN - confirm on the portal] | Crime layer |
| `raw/inegi_street_fronts/inegi_2020_street_fronts.gpkg` | INEGI 2020 street-front survey, from the NFI project drive | INEGI terms of free use, credit required; [UNKNOWN - confirm the exact product name] | `processed/street_fronts.geojson` |
| `raw/inegi_envipe_2026/` | INEGI ENVIPE 2026 tables III and IV (90% intervals), reference year 2025 | INEGI terms of free use, credit required | Not used by the model yet |

## How the crime layer is made

1. Keep records whose location is inside `study_boundary.geojson`.
2. Keep the crime types listed in `CRIME_GROUPS`. They match the types in the earlier 933-record file.
3. Group the records into H3 resolution 12 cells and publish only the cell centre and the number of records.

`processed/layer_log.json` records how many rows each step kept or dropped.

## Known limits

- Rows are victims, not incidents, so one event can appear more than once.
- The records are reports. INEGI estimates that about 94% of crime in Mexico City went unreported or
  uninvestigated in 2025 (ENVIPE 2026, table 3.3: 90% interval 92.6-94.7%).
- About 5% of the citywide rows have no location and cannot be placed.
- Threats (`AMENAZAS`) can include phone or home threats. Sexual abuse (`ABUSO SEXUAL`) is not included yet.
- The model marks an area as risky if it has any record. It does not weight by the number of records.
- The street-front survey says whether a feature is present on a block side, not how many there are or where.
  It is not connected to the model yet. Scenario A still has no stall positions.

## Scenario B files removed on 2026-12-29

- `shade.geojson`: shapes were in Freetown, Sierra Leone. Scenario B now uses the same trees as Scenario A.
- `furniture.geojson`: a copy of the tree layer, not seating.
- `surfaces.geojson`: one shape covering about two thirds of the site, which marked almost everything as redesigned.

The seven areas in `scenarioA/publicspace.geojson` stand in for the redesigned surface until the final
design is supplied. Canopies, seating and new lighting are not modelled.
