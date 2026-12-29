# PROCESSMAP

Every actor that runs at the same time as another, what they share, and who owns each piece of state. Update it after every structural change, like CODEMAP.md. All times are UTC.

## Actors

| Actor | How it starts | Lifetime | Reads | Writes |
| --- | --- | --- | --- | --- |
| record-extra | cron-job.org, every minute | one request | Renfe, GTFS-RT, Open-Meteo | `data`: `extra/` |
| record-gps | cron-job.org, every 5 min (minute 0) | one request | Renfe, its daily file | `data`: `gps/`, `gps-night/` |
| record-stats | cron-job.org, every 5 min (minute 2) | one request | Renfe, `/api/fleet`, its daily file | `data`: `stats/` |
| record-cercanias | cron-job.org, every 5 min (minute 3) | one request | GTFS-RT, Renfe alerts | `data`: `cercanias/` |
| record-regional | cron-job.org, every 5 min (minute 4) | one request | CTB, Euskotren, FGC, and their alerts | `data`: `regional/` |
| record-env | cron-job.org, every 15 min | one request | AEMET, IGN, NOAA, Copernicus, DGT | `data`: `env/` |
| record-schedule | cron-job.org, hourly | one request | Renfe | `data`: `schedule/` |
| record-context | cron-job.org, hourly | one request | Open-Meteo, Renfe alerts | `data`: `weather/`, `alerts/` |
| /api/fleet | every open page (15 s), record-stats | one request | Renfe | Redis |
| /api/history | every open page, dashboard | one request | Redis | Redis: `visitors:all` when it is empty |
| /api/analytics | every page load | one request | the visit | Redis |
| validate-data | GitHub schedule, daily 06:30 | one job | `data` | one lasting issue on failure |
| update-charts | GitHub schedule, daily 07:15 | one job | `data` | `gallery`, `README.md` on `main` |
| build-db | GitHub schedule, daily 08:15 and Sunday 09:15 | one job | `data`, releases | releases `db-YYYY-MM` |
| archive-timetables | GitHub schedule, daily 12:45 | one job | Renfe GTFS timetables | release `timetables` |
| prune-data | GitHub schedule, Sunday 10:15 | one job | `data`, releases | `data`: removes the per-capture folders of verified old days |
| backup-data | GitHub schedule, Sunday 04:00 | one job | `data` | releases `backup-*` |

GitHub starts the scheduled jobs hours late, so their order is not guaranteed.

## Shared resources

| Resource | Actors | Lock or rule |
| --- | --- | --- |
| tip of the `data` branch | every recorder, prune-data | no lock: GitHub answers 409 when the tip moved and the writer retries; prune-data rebases and retries |
| `gps/`, `stats/` daily files | their one recorder | the write carries the sha that was read; on 409 or 422 it reads again |
| Redis aggregates | every `/api/fleet` request; `/api/history` reads without the lock | `stats_lock`, set with NX and an expiry of 270 s, never released early; `last_routes_ts` is touched only by its holder |
| `GH_TOKEN` (Vercel Production) | every recorder | one credential: when it dies, every recorder stops at once |
| `main` branch | update-charts, people | update-charts rebases before pushing |

## State ownership

| State | Owner | Persisted in | At which transition | Restart point |
| --- | --- | --- | --- | --- |
| raw captures | the recorders | `data` branch | at the end of each request | nothing to resume: the live feeds keep no past, a missed capture is lost |
| Redis aggregates and `last_routes_ts` | the holder of `stats_lock` | Redis | one pipeline at the end of `recordStats` | none: if the holder dies, that sample is lost and the next one waits for the lock to expire |
| `lastAttempt` | each `/api/fleet` instance | memory only | before the lock is asked for | losing it costs one extra lock request |
| daily partitions | build-db | releases `db-YYYY-MM` | after Codd's checks pass | rebuilt from `data` while the raw day is kept (30 days) |
| Renfe timetables | archive-timetables | release `timetables` | once per version | none: Renfe overwrites them, a missed version is lost |
| charts and summary | update-charts | `gallery` branch | after the build | rebuilt whole every day |
| schedule of the recorders | the owner | cron-job.org account | by hand | cron-job.org disables a job after repeated failures; it is enabled again by hand |
