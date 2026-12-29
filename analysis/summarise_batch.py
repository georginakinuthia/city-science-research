"""Compare each variant with Scenario A, seed by seed.

Run after `npm run batch`:  .venv/bin/python analysis/summarise_batch.py [results/batch]

The 95% interval describes how much the answer moves between simulation runs.
It does not measure how well the model matches the real Tacubaya.
"""
import csv
import statistics as st
import sys
from pathlib import Path

from scipy.stats import t


def paired_difference(baseline, variant):
    """Mean of (variant - baseline) over matching seeds, with a 95% interval."""
    seeds = sorted(baseline.keys() & variant.keys())
    if len(seeds) < 2:
        raise ValueError('Need at least 2 matching seeds.')
    gaps = [variant[s] - baseline[s] for s in seeds]
    half = t.ppf(0.975, len(gaps) - 1) * st.stdev(gaps) / len(gaps) ** 0.5
    mean = st.mean(gaps)
    return mean, mean - half, mean + half


def summarise(rows):
    metrics = [k for k in rows[0] if k not in ('variant', 'seed')]
    data = {}
    for row in rows:
        for m in metrics:
            data.setdefault(row['variant'], {}).setdefault(m, {})[int(row['seed'])] = float(row[m])
    out = []
    for variant, values in data.items():
        for m in metrics:
            line = {'variant': variant, 'metric': m, 'runs': len(values[m]), 'mean': round(st.mean(values[m].values()), 3)}
            if variant != 'A' and 'A' in data:
                gap = paired_difference(data['A'][m], values[m])
                line |= dict(zip(('minus_A', 'ci95_low', 'ci95_high'), (round(v, 3) for v in gap)))
            out.append(line)
    return out


def main():
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else 'results/batch')
    with open(folder / 'runs.csv', newline='') as f:
        lines = summarise(list(csv.DictReader(f)))
    with open(folder / 'summary.csv', 'w', newline='') as f:
        writer = csv.DictWriter(f, ['variant', 'metric', 'runs', 'mean', 'minus_A', 'ci95_low', 'ci95_high'],
                                lineterminator='\n')
        writer.writeheader()
        writer.writerows(lines)
    print((folder / 'summary.csv').read_text())


if __name__ == '__main__':
    main()
