# State

## Now
All 8 recorder jobs run on their own, with new data since 2026-12-29: what gives the Cercanias delay Renfe no longer sends, service incidents every 5 minutes, regional alerts, DGT road incidents near the tracks, and the timetables archived daily. The database loads all of it and prune keeps a day with a key it does not know. ERAIL is in `static/erail_es.csv` of the `data` branch. In progress:
- Cercanias charts and summary with the delay computed from the timetable.

## Generated
Last capture on the `data` branch:
<!-- render:last_capture -->
2026-12-29T16:26:54Z README: the fields recorded since 2026-12-29, DGT and ERAIL
<!-- /render:last_capture -->

Last run of each workflow:
<!-- render:workflows -->
archive-timetables: success 2026-12-29T16:02:48Z
backup-data: success 2026-12-27T10:58:10Z
build-db: success 2026-12-29T16:25:56Z
ci: success 2026-12-29T16:25:56Z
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
1. Publish those charts and say on the /datos page that the delay is computed.
2. Use ERAIL in the accident timeline instead of the unverified seed list.
3. On 2026-12-31, check the validation and the partition of 2026-12-30, the first complete day.
