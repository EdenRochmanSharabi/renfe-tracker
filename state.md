# State

## Now
Recording works again. Renfe dropped the `delay` of Cercanias during the outage, so captures since 2026-12-29 15:01 UTC hold none. It can be computed from the expected arrival and Renfe's GTFS timetable (437 of 438 live trips match). In progress, not deployed:
- recorders: save trip id, expected arrival, platform, position time and the routes of each alert;
- daily archive of the timetables, the new columns in the partitions, a daily check of empty fields;
- text under 11 px on the site; a study of new live sources.

## Generated
Last capture on the `data` branch:
<!-- render:last_capture -->
2026-12-29T15:51:08Z extra 2026-12-29 15-51
<!-- /render:last_capture -->

Last run of each workflow:
<!-- render:workflows -->
backup-data: success 2026-12-27T10:58:10Z
build-db: failure 2026-12-28T18:58:11Z
ci: success 2026-12-29T15:50:53Z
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
- Choose which new sources to record.

## Open
- The text "La paradoja del AVE" on the home page has not been checked against any source.
- One to three hourly `weather` or `alerts` files are missing on some days (2026-11-25, 2026-12-01); the reason is only in the reply cron-job.org receives.
- Gaps of 133 and 158 min in `cercanias` on 2026-11-10 and 2026-11-16, not explained.
- `validate-data` will fail for 2026-12-29, a partial day. The first complete day can be 2026-12-30.
- `build-db` always builds yesterday: a start delayed past midnight UTC skips a day.

## Next
Deploy the recorders, then make the Cercanias charts and summary use the computed delay.
