# CODEMAP

Map of the code: what each file does, who uses it and where its checks are. Update it after every structural change.
Layers and limits: `design.json`. Actors and shared state: `PROCESSMAP.md`. Data formats: README of the `data` branch.

## recorders (`lib/`)
Each `record-*.js` exports by default `handler(req, res)`: checks `x-cron-secret`, fetches one source, writes to the `data` branch through the GitHub contents API. All are used by `api/record.js`; checks: `scripts/test-dispatcher.mjs`, `scripts/test-recorders.mjs`.

| File | What it saves | Contract |
| --- | --- | --- |
| `record-gps.js` | long-distance positions, one daily file (`gps/`, or `gps-night/` under 20 trains) | reads: daily file and its sha; writes: the same file; after: the read in the same attempt |
| `record-stats.js` | fleet delay summary, one daily file (`stats/`); also calls `/api/fleet`, which feeds Redis | reads: daily file and its sha; writes: the same file; after: the read in the same attempt |
| `record-extra.js` | one file per minute: trains, GTFS-RT vehicles and updates, weather points | writes: new file; after: nothing |
| `record-cercanias.js` | Cercanias vehicle positions with trip id, expected arrival, platform and position time, and the Renfe service incidents (`al`, `an`), one file per capture | writes: new file; after: nothing |
| `record-regional.js` | Metro Bilbao, Euskotren and FGC, and their service alerts, one file per capture | writes: new file; after: nothing |
| `record-env.js` | AEMET, IGN, NOAA and Copernicus context, and DGT road incidents near the tracks, one file per capture | writes: new file; after: nothing |
| `road-incidents.js` | not a recorder: `roadsNearRail(xml, network)` keeps the DATEX II situations within 200 m of `data/rail-lines.json` | none |
| `record-schedule.js` | planned timetable of the running trains, one file per hour | writes: new file; after: nothing |
| `record-context.js` | `getWeather` (0.5 degree grid) and `getAlerts` (Renfe alerts, cancellations), one file each per hour; `read` tries each source up to 3 times and logs the cause | writes: two new files; after: nothing |

## api (`api/`)
Checks of `fleet.js`, `history.js` and the dashboard script: `scripts/test-api.mjs`.

| File | What it does | Used by |
| --- | --- | --- |
| `record.js` | dispatches `/api/record?src=<name>` to a recorder; `vercel.json` rewrites `/api/record-<name>` to it | cron-job.org |
| `fleet.js` | proxies the Renfe fleet feed; `recordStats` stores aggregates in Redis, at least 270 s apart. reads: `stats_lock`, `last_routes_ts`; writes: `delay_stats`, `route_stats`, `dist:all`, `ragg:*`; after: `stats_lock` | `js/data.js`, `record-stats.js` |
| `routes.js` | proxies the Renfe timetable feed | `js/data.js` |
| `history.js` | delay history from Redis, or `data/history-snapshot.json` when Redis fails (`fromSnapshot`) | `js/history.js`, `js/app.js`, `dashboard.html` |
| `analytics.js` | stores one visit. writes: `visits*`, `visitors:*`, `geo:*`, `analytics:*` | `js/app.js` |

## web (`js/`, pages at the root)
Plain scripts that share the global `RENFE`; `index.html` loads them in this order. Check of `narrative.js` and `map.js`: `scripts/test-web.mjs`.

| File | What it does |
| --- | --- |
| `stations.js` | station catalogue and the verified code to name table |
| `data.js` | fetches and normalises the fleet and the routes |
| `history.js` | `RENFE.History`: server history and per-train samples |
| `map.js` | `RENFE.Map`: the MapLibre map |
| `charts.js` | `RENFE.Charts`: the panel charts |
| `app.js` | polling, filters, panel, details, telemetry |
| `narrative.js` | charts of the section "El ferrocarril español en datos": `yearlyData` aligns the series, one `draw*` function per chart, from `data/narrative.json` (official series, a source per value); the deaths come from `static/eurostat_es.json` of the `data` branch |

Pages: `index.html` (map), `dashboard.html` (visits, needs the token), `datos.html` (daily summary from the `gallery` branch), `accidente.html` (reads `data/accidente.json`).

## scripts (`scripts/`)
| File | What it does | Used by |
| --- | --- | --- |
| `validate_data.py` | `check(root, day)`: captures, gaps and JSON of one UTC day, and `unfilled`: fields a source stopped filling; owns `PER_CAPTURE`, `HOURLY`, `SCALE`, `FILLED` | `validate-data.yml`, `charts/summary.py` |
| `test_validate_data.py` | check of `validate_data.py` | `ci.yml` |
| `health_index.py` | hourly anomaly score per 0.25 degree cell | `charts/safety.py` |
| `build-history-snapshot.mjs` | builds `data/history-snapshot.json` from the `data` branch | by hand |
| `build-rail-geometry.js` | builds `data/rail-network.json` from OpenStreetMap | `npm run build:rail` |
| `build-rail-lines.mjs` | builds `data/rail-lines.json`, every railway line in use in Spain, from the OpenStreetMap cache | `npm run build:rail-lines` |
| `test-dispatcher.mjs` | check of `api/record.js` | `ci.yml` |
| `test-recorders.mjs` | check of the recorders with stubbed feeds | `ci.yml` |
| `test-api.mjs` | check of the Redis gate, the cache headers and the dashboard refresh | `ci.yml` |
| `test-web.mjs` | check of the historical charts, `data/narrative.json` and the station names of the map | `ci.yml` |
| `report-issue.sh` | comments on the open issue with the same title, or creates it | every scheduled workflow |
| `db/schema.sql` | tables, constraints, views and catalogue of a daily partition | `db/ingest.py` |
| `db/ingest.py` | `build`: one DuckDB partition per UTC day; `checksums`; `verify` against the published one, over the columns it has; `check_keys` reports raw keys that `keys.json` does not list | `build-db.yml`, `prune-data.yml` |
| `db/keys.json` | the keys and row fields of each raw source that `ingest.py` loads; a new recorder field is added here too | `db/ingest.py` |
| `db/test_ingest.py` | check of `ingest.py` exit codes and of `report-issue.sh` | `ci.yml` |
| `db/archive-timetable.sh` | keeps a version of a Renfe timetable in the release `timetables`, once per content | `archive-timetables.yml` |
| `db/federate.py` | `attach`: queries several partitions as one database, joined by column name | `db/test_codd.py`, by hand |
| `db/test_codd.py` | Codd's rules 0 to 12 over real partitions | `build-db.yml` |
| `charts/build.py` | builds every chart of `eden.py`, `maps.py`, `safety.py` with `style.py` | `update-charts.yml` |
| `charts/common.py` | loading shared by the charts (`gps`, `cercanias`, `mad`, `need`, `span`) | the chart modules, `summary.py` |
| `charts/cercanias_delay.py` | `Delays`: the delay of a Cercanias row, published or computed from the archived timetable | `common.py`, `health_index.py`, `update-charts.yml` |
| `charts/safety.py` | accident charts; `erail(D)` reads `static/erail_es.csv` | `charts/build.py` |
| `charts/test_cercanias_delay.py`, `charts/test_safety.py` | checks of the two above | `ci.yml` |
| `charts/summary.py` | `summary.json` for `datos.html` | `update-charts.yml` |
| `charts/readme.py` | rewrites the Gallery section of `README.md` | `update-charts.yml` |

## Commands
Python runs from the one environment: `.venv/bin/python`, dependencies in `scripts/charts/requirements.txt` and `scripts/db/requirements.txt`.
