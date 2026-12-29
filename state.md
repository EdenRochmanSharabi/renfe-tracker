# State

## Now
Recording works again and the bug fixes are deployed (BITACORA.md). Official sources are being looked up for the four historical charts with unverified figures.

## Generated
Last capture on the `data` branch:
<!-- render:last_capture -->
2026-12-29T15:17:13Z extra 2026-12-29 15-17
<!-- /render:last_capture -->

Last run of each workflow:
<!-- render:workflows -->
backup-data: success 2026-12-27T10:58:10Z
build-db: failure 2026-12-28T18:58:11Z
ci: success 2026-12-29T15:16:41Z
prune-data: success 2026-12-27T16:57:53Z
update-charts: success 2026-12-28T17:40:50Z
validate-data: failure 2026-12-28T17:06:01Z
<!-- /render:workflows -->

Dispatcher check:
<!-- render:dispatcher -->
dispatcher ok
<!-- /render:dispatcher -->

## Pending from the owner
- Replace the `GH_TOKEN`, which was pasted in a chat: regenerate it, save it in Vercel Production and redeploy.
- Turn on the failure notifications of the cron-job.org jobs.
- Watch the Upstash quota: the Redis snapshots will roughly double.

## Open
- One to three hourly `weather` or `alerts` files are missing on some days (2026-11-25, 2026-12-01); the reason is only in the reply cron-job.org receives.
- Gaps of 133 and 158 min in `cercanias` on 2026-11-10 and 2026-11-16, not explained.
- `validate-data` will fail for 2026-12-29, a partial day. The first complete day can be 2026-12-30.
- `build-db` always builds yesterday: a start delayed past midnight UTC skips a day.

## Next
Replace or remove the four historical charts, then close the issues of the outage.
