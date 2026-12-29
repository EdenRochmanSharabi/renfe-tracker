# BITACORA

Dated history: milestones, incidents, decisions. Append, never rewrite.

## 2026-12-29: recording outage found, and general-rules adopted
- **Incident.** Every recorder stopped at 2026-12-18 09:49 UTC. The `GH_TOKEN` of Vercel Production, created on 2026-09-19, was rejected by GitHub (401 Bad credentials), so no capture could be saved. The logs of 2026-12-29 show no more calls from cron-job.org.
- **Loss.** No capture exists between 2026-12-18 09:49 and 2026-12-29 15:01 UTC, and the live feeds keep no past.
- **Repair.** The owner issued a token with Contents write on this repository; it is stored in Vercel Production, the same code was redeployed and the 8 recorders saved one capture each.
- **Decision.** The project follows general-rules: tracking files, one `.venv`, and `design.json` with the layers recorders, api, web and scripts and 300 lines per code file. The four files already over the limit may shrink and never grow.
- **Found.** Euskotren was not recorded: `record-regional.js` asks for minutes 3, 18, 33 and 48, and on 2026-12-17 every regional capture ran at minutes 4, 9, 14 and so on.
- **Found.** On a day without data, `ingest.py` ended with success and built nothing, and `build-db` failed later with "Table with name station does not exist".
