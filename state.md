# State

## Now
Recovering from the recording outage of 2026-12-18 (BITACORA.md) and fixing the bugs it exposed.

## Generated
Last capture on the `data` branch:
<!-- render:last_capture -->
2026-12-29T15:02:03Z env/2026-12-29/15-02
<!-- /render:last_capture -->

Last run of each workflow:
<!-- render:workflows -->
backup-data: success 2026-12-27T10:58:10Z
build-db: failure 2026-12-28T18:58:11Z
prune-data: success 2026-12-27T16:57:53Z
update-charts: success 2026-12-28T17:40:50Z
validate-data: failure 2026-12-28T17:06:01Z
<!-- /render:workflows -->

Dispatcher check:
<!-- render:dispatcher -->
dispatcher ok
<!-- /render:dispatcher -->

## Pending from the owner
- Enable the 8 recorder jobs again at cron-job.org, with its failure notifications on.
- Replace the `GH_TOKEN`, which was pasted in a chat, once recording is stable.

## Open
- One to three hourly `weather` or `alerts` files are missing on some days (2026-11-25, 2026-12-01). Cause unknown: the reason is only in the reply that cron-job.org receives.
- Gaps of 133 and 158 min in `cercanias` on 2026-11-10 and 2026-11-16, not explained.

## Next
Fix Euskotren, the days without data in `build-db`, the repeated daily issues, and `record-stats` hiding a missing token.
