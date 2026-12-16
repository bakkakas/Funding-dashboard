#!/usr/bin/env python3
"""One-off recovery from actual repository snapshots, not daily market totals.

Select each KST day's last committed rolling snapshot, in chronological order.
The rolling overlap preserves observed slots; later snapshots win for a slot.
Run from a full-history checkout: python3 scripts/backfill_intraday_archive.py
"""
import json
import subprocess
from datetime import datetime, timedelta, timezone
from intraday_archive import ROOT, archive_intraday


def main():
    log = subprocess.check_output(['git', 'log', '--first-parent', '--reverse',
                                   '--format=%H %ct', 'HEAD', '--', 'foreign_flow_data.json'], cwd=ROOT, text=True)
    commits = {}
    for line in log.splitlines():
        sha, timestamp = line.split()
        day = datetime.fromtimestamp(int(timestamp), timezone(timedelta(hours=9))).date().isoformat()
        commits[day] = sha
    def snapshots():
        for sha in commits.values():
            saved = json.loads(subprocess.check_output(['git', 'show', f'{sha}:foreign_flow_data.json'], cwd=ROOT))
            yield saved.get('marketIntraday', {})
        yield json.loads((ROOT / 'foreign_flow_data.json').read_text()).get('marketIntraday', {})
    index = archive_intraday(snapshots())
    print(json.dumps({'snapshots': len(commits), 'dates': len(index['dates']),
                      'first': index['dates'][0], 'last': index['dates'][-1]}, ensure_ascii=False))


if __name__ == '__main__':
    main()
