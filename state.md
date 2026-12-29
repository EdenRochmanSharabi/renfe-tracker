# State

## Now
All 8 recorder jobs run on their own, with new data since 2026-12-29: what gives the Cercanias delay Renfe no longer sends, service incidents every 5 minutes, regional alerts, DGT road incidents near the tracks, and the timetables archived daily. The database loads all of it and prune keeps a day with a key it does not know. ERAIL is in `static/erail_es.csv` of the `data` branch and draws the accident timeline. The Cercanias charts use the delay computed from the timetable.

## Generated
Last capture on the `data` branch:
<!-- render:last_capture -->
2026-12-29T17:09:08Z extra 2026-12-29 17-09
<!-- /render:last_capture -->

Last run of each workflow:
<!-- render:workflows -->
archive-timetables: success 2026-12-29T16:02:48Z
backup-data: success 2026-12-27T10:58:10Z
build-db: success 2026-12-29T16:30:47Z
ci: success 2026-12-29T16:33:27Z
prune-data: success 2026-12-27T16:57:53Z
update-charts: success 2026-12-29T16:33:29Z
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
- One to three hourly `weather` or `alerts` files are missing on some days (2026-11-25, 2026-12-01); the reason is only in the reply cron-job.org receives.
- Gaps of 133 and 158 min in `cercanias` on 2026-11-10 and 2026-11-16, not explained.
- `validate-data` will fail for 2026-12-29, a partial day. The first complete day can be 2026-12-30.
- `build-db` always builds yesterday: a start delayed past midnight UTC skips a day.

## Next
1. A database of the public data of every Spanish administration, hosted in a cloud, in its own project; rail becomes one section later. Proposed: first an index of datos.gob.es (at least 117,600 datasets), Parquet on Cloudflare R2. The owner decides the cloud, the separate project and the name.
2. On 2026-12-31, check the validation and the partition of 2026-12-30, the first complete day.
3. After a week, compare the computed Cercanias delay with the levels before the outage.
