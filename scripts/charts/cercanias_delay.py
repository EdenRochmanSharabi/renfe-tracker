"""Delay of a Cercanias row in seconds: the one Renfe published, else computed from the archived timetable, else None.
Computed = expected arrival at the next stop minus its planned arrival in stop_times.txt (Europe/Madrid, may pass 24:00:00).
Usage: python3 cercanias_delay.py DATA_DIR < ASSET_NAMES   (prints the timetables the captures of DATA_DIR need)"""
import csv, datetime as dt, io, re, sys, zipfile
from functools import cache
from pathlib import Path
from zoneinfo import ZoneInfo
MAD = ZoneInfo("Europe/Madrid")
DAY_S = 86400
HALF_DAY_S = DAY_S // 2
NOON = dt.time(12)
FEED = "Renfe GTFS-RT"
ASSET = re.compile(r"cercanias-(\d{4}-\d\d-\d\d)-\w+\.zip")
def log(point, text):
    print(f"{dt.datetime.now():%H:%M:%S} [devlog] cercanias_delay.{point} {text}", file=sys.stderr)
def pick(names, day):
    """The newest timetable first seen on or before `day`, else the oldest one, else None."""
    seen = sorted((m[1], n) for n in names if (m := ASSET.fullmatch(n)))
    if not seen: return None
    return max((s for s in seen if s[0] <= day), default=seen[0])[1]
def unwrap(seconds):
    """The feed wraps the delay mod 86400 around midnight (+88980 then -83820 for the same train)."""
    return (seconds + HALF_DAY_S) % DAY_S - HALF_DAY_S
@cache
def service_starts(epoch_day):
    """Second 0 (noon minus 12 h, as GTFS defines it) of the service days an arrival of this UTC day can belong to."""
    noon = dt.datetime.combine(dt.datetime.fromtimestamp(epoch_day * DAY_S, dt.timezone.utc), NOON, MAD)
    return [int((noon + dt.timedelta(d)).timestamp()) - HALF_DAY_S for d in (-1, 0, 1)]
def late(arrival, planned):
    h, m, s = map(int, planned.split(":"))
    clock = dt.timedelta(hours=h, minutes=m, seconds=s) // dt.timedelta(seconds=1)
    return min((arrival - start - clock for start in service_starts(arrival // DAY_S)), key=abs)
class Delays:
    """add() every row in order, then seconds() gives one delay or None per row and reads each timetable once."""
    def __init__(self, folder):
        self.timetables = {p.name: p for p in Path(folder).glob("*.zip")}
        self.pick = cache(lambda day: pick(self.timetables, day))
        self.delays, self.pending, self.computed_from = [], {}, None
    def add(self, day, row):
        delay, trip, arrival, stop = (row + [None] * 3)[6:10]
        if delay is None and trip and arrival and stop:
            trips = self.pending.setdefault(self.pick(day), {})
            trips.setdefault(trip, {}).setdefault(stop, []).append((len(self.delays), arrival, day))
        self.delays.append(None if delay is None else unwrap(delay))
    def seconds(self):
        for name, trips in self.pending.items():
            rows = [r for stops in trips.values() for same_stop in stops.values() for r in same_stop]
            try:
                if name: self._compute(self.timetables[name], trips)
                else: print(f"::warning::no Cercanias timetable: {len(rows)} rows stay without a delay", file=sys.stderr)
            except zipfile.BadZipFile as e: print(f"::warning::{name} is not readable, {len(rows)} rows stay without a delay: {e}", file=sys.stderr)
            found = sum(self.delays[i] is not None for i, _, _ in rows)
            log("seconds", f"timetable={name} rows={len(rows)} computed={found} share={found / len(rows):.3f}")
        self.pending = {}
        return self.delays
    def _compute(self, path, trips):
        with zipfile.ZipFile(path) as z, z.open("stop_times.txt") as f:
            lines = csv.reader(io.TextIOWrapper(f, "utf-8-sig"))
            header = [h.strip() for h in next(lines)]
            trip, stop, planned = (header.index(h) for h in ("trip_id", "stop_id", "arrival_time"))
            for line in lines:
                if line[trip] not in trips: continue
                for i, arrival, day in trips[line[trip]].get(line[stop].strip(), ()):
                    delay = late(arrival, line[planned])
                    # a circular line passes the same stop twice: keep the nearest
                    if self.delays[i] is None or abs(delay) < abs(self.delays[i]): self.delays[i] = delay
                    self.computed_from = min(self.computed_from or day, day)
    @property
    def source(self):
        if not self.computed_from: return FEED
        return f"{FEED}; delays from {self.computed_from} are computed, not published by Renfe: expected arrival at the next stop minus the timetable"
if __name__ == "__main__":
    if len(sys.argv) != 2: sys.exit(__doc__)
    names = sys.stdin.read().split()
    needed = {pick(names, p.name) for p in Path(sys.argv[1], "cercanias").iterdir()} - {None}
    log("needed", f"offered={len(names)} needed={len(needed)}")
    print("\n".join(sorted(needed)))
