# BITACORA

Dated history: milestones, incidents, decisions. Append, never rewrite.

## 2026-12-29: recording outage found, and general-rules adopted
- **Incident.** Every recorder stopped at 2026-12-18 09:49 UTC. The `GH_TOKEN` of Vercel Production, created on 2026-09-19, was rejected by GitHub (401 Bad credentials), so no capture could be saved. The logs of 2026-12-29 show no more calls from cron-job.org.
- **Loss.** No capture exists between 2026-12-18 09:49 and 2026-12-29 15:01 UTC, and the live feeds keep no past.
- **Repair.** The owner issued a token with Contents write on this repository; it is stored in Vercel Production, the same code was redeployed and the 8 recorders saved one capture each.
- **Decision.** The project follows general-rules: tracking files, one `.venv`, and `design.json` with the layers recorders, api, web and scripts and 300 lines per code file. The four files already over the limit may shrink and never grow.
- **Found.** Euskotren was not recorded: `record-regional.js` asks for minutes 3, 18, 33 and 48, and on 2026-12-17 every regional capture ran at minutes 4, 9, 14 and so on.
- **Found.** On a day without data, `ingest.py` ended with success and built nothing, and `build-db` failed later with "Table with name station does not exist".

## 2026-12-29: bugs fixed and deployed
- **Recording is back.** The owner enabled the cron-job.org jobs; captures arrive on their own since 15:13 UTC.
- **Redis history.** Over 30 days there were 2153 gaps of 10 minutes and 268 of 5: the gate asked for 5 full minutes. Gate and lock now last 270 s.
- **Pruned history.** `prune-data` removed `gps/`, `gps-night/` and `stats/` with the per-capture folders, and the charts lost 2026-10-31 to 2026-11-19. It keeps them now, and the 60 original files were restored from the git history (`2d6bfc516` on `data`; undo with `git revert`).
- **Deaths chart.** Nine of its ten hardcoded years did not match Eurostat; it now reads the stored series.
- **Also fixed.** Euskotren, `record-stats` answering 200 without saving, days without data in `build-db`, one issue per day for one problem, private analytics cacheable by the CDN, the dashboard refresh, an invented maximum of 0 in the worst routes.
- **Decision.** The other four historical charts get official sources, or are removed where none exists.
- **Historical charts.** None of the four hand-typed series matched an official one. They now read `data/narrative.json` (Renfe, European Commission RMMS, FFE, Observatorio del Ferrocarril), and the unsupported claims of the texts were corrected or removed. The punctuality percentages are calculated from the train counts behind Renfe's public panel.
- **Lost field.** Renfe removed `delay` from its trip updates between 2026-12-18 and 2026-12-29: 0 of 424 trains carry it in the 15:43 capture, 406 of 406 did on 2026-12-18 09:43. **Decision:** save what allows computing it and archive the timetables.
- **New data.** The recorders save the Cercanias trip id, expected arrival, platform and position time (first capture 15:58 UTC), and the timetables are archived in the release `timetables`. Captures of 2026-12-29 15:01 to 15:53 have positions and no delay.
- **Missing partitions.** `db-2026-12` had none for 2026-12-09 and 2026-12-13, though their raw data exists; both builds were started by hand.
- **Sources studied.** Chosen: incidents every 5 minutes, regional alerts, timetables, DGT incidents near the tracks, ERAIL. Adif and Iryo refuse automatic access; Ouigo has no open live feed.
- **Incidents.** Since 16:08 UTC each Cercanias capture keeps the alerts present and the recent ones in full: 66% of new alerts used to appear in a single hourly file. DGT road incidents within 200 m of any railway line ride on `record-env`; the reference is `data/rail-lines.json`, because the network of the map lost 38 of 96 near situations in a sample.
- **Database.** The partitions load the incidents, and `keys.json` guards against raw keys nobody reads. A verification of random published days with the new code passed on GitHub.
- **ERAIL.** The 358 investigations of Spain (2006 to 2026) are published in `static/`, citing the European Union Agency for Railways.
- **Charts.** Cercanias delays are computed since 2026-12-29 (99.9% of the rows with an expected arrival). The accident timeline draws ERAIL instead of the unverified seed list.
- **Decision.** The historical section of the home page is neutral reference data now ("El ferrocarril español en datos"): the opinion texts and "La paradoja del AVE" are gone.
- **Decision.** The project will grow into a platform of Spanish public data, with rail as one section.
