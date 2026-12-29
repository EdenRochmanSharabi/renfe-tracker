# State

## Now
Recording works. Since 2026-12-29 15:58 UTC the Cercanias captures hold what gives the delay Renfe no longer sends (trip id, expected arrival), the timetables are archived daily and the partitions have the new columns. In progress, not deployed:
- service incidents every 5 minutes, and the alerts of FGC, Metro Bilbao and Euskotren.

## Generated
Last capture on the `data` branch:
<!-- render:last_capture -->
2026-12-29T16:03:08Z extra 2026-12-29 16-03
<!-- /render:last_capture -->

Last run of each workflow:
<!-- render:workflows -->
archive-timetables: success 2026-12-29T16:02:48Z
backup-data: success 2026-12-27T10:58:10Z
build-db:  2026-12-29T16:04:01Z
ci: success 2026-12-29T16:02:48Z
prune-data: success 2026-12-27T16:57:53Z
update-charts: success 2026-12-29T15:43:52Z
validate-data: failure 2026-12-29T15:19:26Z
<!-- /render:workflows -->

Dispatcher check:
<!-- render:dispatcher -->
dispatcher ok
<!-- /render:dispatcher -->

## Pending from the owner
- Create a new `GH_TOKEN` (the present one was pasted in a chat), save it in Vercel Production, redeploy, then delete the old one.
- Turn on the failure notifications of the cron-job.org jobs. Watch the Upstash quota.
- Decide whether to register at the National Access Point for the Ouigo timetable.

## Open
- The text "La paradoja del AVE" on the home page has not been checked against any source.
- One to three hourly `weather` or `alerts` files are missing on some days (2026-11-25, 2026-12-01); the reason is only in the reply cron-job.org receives.
- Gaps of 133 and 158 min in `cercanias` on 2026-11-10 and 2026-11-16, not explained.
- `validate-data` will fail for 2026-12-29, a partial day. The first complete day can be 2026-12-30.
- `build-db` always builds yesterday: a start delayed past midnight UTC skips a day.

## Next
1. Cercanias charts, summary and health index with the computed delay.
2. DGT incidents near the tracks, on the env recorder.
3. The ERAIL accidents of Spain (local copy in `data/erail/`) as reference data, citing ERA.
