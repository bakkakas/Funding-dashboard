"""Preserve observed intraday snapshots by date; never synthesize missing values."""
import json
import math
import re
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / 'data' / 'market-intraday'
MARKETS = ('KOSPI', 'KOSDAQ')
KEYS = ('foreign', 'individual', 'institution', 'otherCorporation')


def valid_row(row):
    if not isinstance(row, dict):
        return False
    try:
        day = row.get('date', '')
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}', day):
            return False
        date.fromisoformat(day)
        clock = row.get('time', '')
        if not re.fullmatch(r'\d{2}:\d{2}', clock):
            return False
        hour, minute = map(int, clock.split(':'))
        if not (0 <= hour <= 23 and 0 <= minute <= 59):
            return False
        return any(isinstance(row.get(k), (int, float)) and not isinstance(row[k], bool)
                   and math.isfinite(row[k]) for k in KEYS)
    except (ValueError, TypeError):
        return False


def in_session(row):
    if not valid_row(row):
        return False
    # Confirmed shifted KRX session for the 2027 CSAT; late snapshots alone
    # are not evidence of extended regular trading on any other date.
    start, end = ('10:00', '16:30') if row['date'] == '2026-11-19' else ('09:00', '15:30')
    return start <= row['time'] <= end


def write_json(path, data):
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + '\n'
    if path.exists() and path.read_text(encoding='utf-8') == text:
        return
    temp = path.with_suffix('.tmp')
    temp.write_text(text, encoding='utf-8')
    temp.replace(path)


def archive_intraday(snapshots, directory=ARCHIVE):
    """Merge oldest-to-newest snapshots, preserving other dates/markets on failure."""
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    days = {}
    for snapshot in snapshots:
        for market in MARKETS:
            for row in snapshot.get(market, []):
                if valid_row(row):
                    days.setdefault(row['date'], {}).setdefault(market, {})[row['time']] = row
    for day, markets in sorted(days.items()):
        path = directory / f'{day}.json'
        # Malformed existing archives are errors, not permission to overwrite them.
        existing = json.loads(path.read_text()) if path.exists() else {}
        if existing and existing.get('date') != day:
            raise ValueError('Intraday archive date mismatch')
        merged = {}
        for market in MARKETS:
            rows = {r['time']: r for r in existing.get('marketIntraday', {}).get(market, [])}
            rows.update(markets.get(market, {}))
            merged[market] = [rows[k] for k in sorted(rows)]
        if not any(in_session(r) for rows in merged.values() for r in rows):
            continue
        write_json(path, {'schemaVersion': 1, 'date': day, 'marketFlowBasis': 'KRX',
                         'marketFlowUnit': 'KRW 100M', 'marketIntraday': merged})
    dates = []
    for path in sorted(directory.glob('????-??-??.json')):
        saved = json.loads(path.read_text())
        counts = {m: sum(in_session(r) for r in saved['marketIntraday'].get(m, [])) for m in MARKETS}
        dates.append({'date': saved['date'], 'markets': counts})
    index = {'schemaVersion': 1, 'dates': dates}
    write_json(directory / 'index.json', index)
    return index
