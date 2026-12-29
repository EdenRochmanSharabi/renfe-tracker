// Offline check of every recorder but gps and schedule (stubbed)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
process.env.CRON_SECRET = "test-secret";
const { default: handler } = await import("../api/record.js");
const { roadsNearRail } = await import("../lib/road-incidents.js");

const CRON_STEP_MINUTES = 5;
const MINUTES_PER_HOUR = 60;
const MS_PER_MINUTE = 60000;
const ET_RUNS_PER_HOUR = 4;
const OK = 200;
const SERVER_ERROR = 500;
const FEED_DOWN = 503;
const BAD_GATEWAY = 502;
const READ_ATTEMPTS = 3;
const RECENT_ALERT_S = 7200;
const STALE_ALERTS_S = 3600;
const WEATHER = "api.open-meteo.com";
const GITHUB = "https://api.github.com/";

const RealDate = Date;
const atMinute = (minute) => RealDate.parse("2027-01-01T10:00:00Z") + minute * MS_PER_MINUTE;
let now = atMinute(0);
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now])); }
  static now() { return now; }
};

let requests = [], rawStatus = OK, trains = [], weatherFailures = 0, feeds = null, regionalAlerts = null, roads = "";
globalThis.fetch = async (url, options = {}) => {
  requests.push({ url, ...options });
  if (options.method === "PUT") return Response.json({});
  if (url.startsWith(GITHUB)) return Response.json({}, { status: 404 });
  if (url.endsWith("flotaLD.json")) return Response.json({ trenes: trains }, { status: rawStatus });
  if (feeds && url.includes("gtfsrt.renfe.com")) {
    const feed = feeds[url.split("/").pop()];
    return Response.json(feed ?? {}, { status: feed ? OK : FEED_DOWN });
  }
  if (url.includes(WEATHER)) {
    if (!weatherFailures) return Response.json([{ current: { time: "2027-01-01T10:00" } }]);
    if (weatherFailures-- % 2) throw new TypeError("fetch failed");
    return Response.json({}, { status: FEED_DOWN });
  }
  if (url.includes("nap.dgt.es")) return new Response(roads);
  if (regionalAlerts && /service-alerts|euskotren_alerts|alerts-gtfs/.test(url)) return new Response(regionalAlerts);
  return Response.json({ results: [] });
};

const call = async (src) => {
  requests = [];
  const out = {};
  const res = { status: (code) => ({ json: (body) => Object.assign(out, { code, body }) }) };
  await handler({ query: { src }, headers: { "x-cron-secret": "test-secret" } }, res);
  console.error(`${new RealDate().toISOString().slice(11, 19)} [devlog] test-recorders.call.done src=${src} code=${out.code} requests=${requests.length}`);
  return out;
};
const written = () => requests.filter((r) => r.method === "PUT")
  .map((r) => JSON.parse(Buffer.from(JSON.parse(r.body).content, "base64").toString()));

process.env.GH_TOKEN = "test-token";
for (let offset = 0; offset < CRON_STEP_MINUTES; offset++) {
  let asked = 0;
  for (let minute = offset; minute < MINUTES_PER_HOUR; minute += CRON_STEP_MINUTES) {
    now = atMinute(minute);
    assert.equal((await call("regional")).code, OK);
    const fetched = requests.some((r) => r.url.includes("gtfsrt_euskotren"));
    assert.equal("et" in written()[0], fetched, `et key at minute ${minute}`);
    if (fetched) asked++;
  }
  assert.equal(asked, ET_RUNS_PER_HOUR, `Euskotren requests per hour at cron offset ${offset}`);
}

const HEADER_ONLY = Buffer.from("0a0d0a03322e301000188cb1cfd906", "hex");
const ONE_ALERT = Buffer.concat([HEADER_ONLY, Buffer.from("12030a0141", "hex")]);
const ALERT_KEYS = ["mb_al", "et_al", "fgc_al"];
const regional = async (minute, feed) => {
  now = atMinute(minute);
  regionalAlerts = feed;
  const { body } = await call("regional");
  return { keys: ALERT_KEYS.filter((k) => k in written()[0]), failed: ALERT_KEYS.filter((k) => body.errors.some((e) => e.startsWith(k + ":"))) };
};
assert.deepEqual(await regional(0, HEADER_ONLY), { keys: [], failed: [] }, "an empty alerts feed is neither a key nor an error");
assert.deepEqual(await regional(0, Buffer.from("<html>")), { keys: [], failed: ALERT_KEYS });
assert.deepEqual(await regional(0, ONE_ALERT), { keys: ALERT_KEYS, failed: [] });
assert.deepEqual(gunzipSync(Buffer.from(written()[0].fgc_al, "base64")), ONE_ALERT);
assert.deepEqual(await regional(CRON_STEP_MINUTES, ONE_ALERT), { keys: [], failed: [] }, "alerts are read once per quarter hour");
now = atMinute(MINUTES_PER_HOUR - 1);

trains = [{ codComercial: "1", ultRetraso: "3", codOrigen: "a", codDestino: "b" }];
const good = await call("stats");
assert.equal(good.code, OK);
assert.equal(good.body.github, true);
assert.equal(Object.values(written()[0].snapshots)[0].total, trains.length);

trains = [];
const empty = await call("stats");
assert.equal(empty.code, OK);
assert.equal(empty.body.reason, "no trains");

rawStatus = FEED_DOWN;
const failed = await call("stats");
assert.equal(failed.code, FEED_DOWN, "a failing raw feed must not answer 200");
assert.equal(failed.body.error, "upstream " + FEED_DOWN);

const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn) => queueMicrotask(fn);
const asked = (part) => requests.filter((r) => r.method !== "PUT" && r.url.includes(part)).length;
const saved = () => requests.filter((r) => r.method === "PUT").map((r) => r.url.split("/contents/")[1].split("/")[0]).sort();

weatherFailures = READ_ATTEMPTS - 1;
const flaky = await call("context");
assert.equal(flaky.code, OK, "weather failing twice must still be saved");
assert.equal(asked(WEATHER), READ_ATTEMPTS);
assert.deepEqual(saved(), ["alerts", "weather"]);

weatherFailures = Infinity;
const down = await call("context");
assert.equal(down.code, BAD_GATEWAY);
assert.equal(asked(WEATHER), READ_ATTEMPTS);
assert.deepEqual(saved(), ["alerts"], "a dead weather source must not lose the alerts");

weatherFailures = 0;
assert.equal((await call("context")).code, OK);
for (const source of [WEATHER, "alerts.json", "trip_updates.json", "trip_updates_LD.json"]) {
  assert.equal(asked(source), 1, `${source} is asked once when nothing fails`);
}
globalThis.setTimeout = realSetTimeout;

rawStatus = OK;
const LAT = 42.6, LON = -3.1, LAT_SAVED = 4260000, LON_SAVED = -310000;
const ARRIVAL = 1798559631, POSITION_TIME = 1798559445, STOPPED_AT = 0;
const DELAY_S = 60, DELAY_MIN = 11, PRODUCT = 16;
const vehicle = (id, label, extra) => ({ id: "VP_" + id, vehicle: {
  position: { latitude: LAT, longitude: LON }, currentStatus: "STOPPED_AT", stopId: "51003", vehicle: { id, label }, ...extra } });
feeds = {
  "vehicle_positions.json": { header: { timestamp: String(POSITION_TIME) }, entity: [
    vehicle("23641", "C4-23641-PLATF.(8)", { trip: { tripId: "3062M23641C4" }, timestamp: String(POSITION_TIME) }),
    vehicle("23553", "C1-23553", { trip: { tripId: "3062M23553C1" }, timestamp: String(POSITION_TIME) }),
    vehicle("23107", "C3-23107", {}),
  ] },
  "trip_updates.json": { entity: [
    { tripUpdate: { trip: { tripId: "3062M23641C4" }, stopTimeUpdate: [
      { stopId: "50701", scheduleRelationship: "SKIPPED" }, { stopId: "50702", departure: { time: String(POSITION_TIME) } },
      { stopId: "50703", arrival: { time: String(ARRIVAL) } }] } },
    { tripUpdate: { trip: { tripId: "3062M23553C1" }, delay: DELAY_S } },
  ] },
  "alerts.json": { header: { timestamp: String(now / 1000) }, entity: [{ id: "AVISO_1", alert: {
    activePeriod: [{ start: "1798547400" }], informedEntity: [{ routeId: "10T0007C3" }, { stopId: "12006" }, { routeId: "" }],
    descriptionText: { translation: [{ text: "aviso" }] } } }] },
};
const base = (id, line, delay) => [id, line, LAT_SAVED, LON_SAVED, STOPPED_AT, "51003", delay];
assert.equal((await call("cercanias")).code, OK);
assert.deepEqual(written()[0].v, [
  [...base("23641", "C4", null), "3062M23641C4", ARRIVAL, "50703", "8", POSITION_TIME],
  [...base("23553", "C1", DELAY_S), "3062M23553C1", null, null, null, POSITION_TIME],
  [...base("23107", "C3", null), null, null, null, null, null],
]);

await call("context");
assert.deepEqual(written().find((f) => f.a).a, [["AVISO_1", "1798547400", null, 3, "aviso", ["10T0007C3"]]]);

const nowS = now / 1000;
const recentStart = nowS - RECENT_ALERT_S;
const alert = (id, start, end) => ({ id, alert: { activePeriod: [{ start: String(start), end }],
  informedEntity: [{ routeId: "10T0007C3" }, { stopId: "12006" }], descriptionText: { translation: [{ text: id }] } } });
const alertsFeed = (entity, age = 0) => ({ header: { timestamp: String(nowS - age) }, entity });
const incidents = [alert("OLD", recentStart - 1), alert("RECENT", recentStart, String(nowS)), { id: "BARE", alert: {} }];
feeds["alerts.json"] = alertsFeed(incidents);
await call("cercanias");
assert.deepEqual(written()[0].al, ["OLD", "RECENT", "BARE"]);
assert.deepEqual(written()[0].an, [["RECENT", recentStart, nowS, "RECENT", ["10T0007C3"], ["12006"]], ["BARE", null, null, "", [], []]]);
for (const broken of [undefined, alertsFeed([null]), alertsFeed(incidents, STALE_ALERTS_S + 1)]) {
  feeds["alerts.json"] = broken;
  assert.equal((await call("cercanias")).body.saved, 3, "no alerts must not lose the vehicles");
  assert.deepEqual(Object.keys(written()[0]), ["f", "v"]);
}

delete feeds["trip_updates.json"];
assert.equal((await call("cercanias")).body.saved, 3, "no trip updates must not lose the vehicles");
assert.deepEqual(written()[0].v[0], [...base("23641", "C4", null), "3062M23641C4", null, null, "8", POSITION_TIME]);

const train = { codComercial: "18014", latitud: LAT, longitud: LON, ultRetraso: String(DELAY_MIN), codEstAnt: "11200",
  codEstSig: "11109", horaLlegadaSigEst: "2026-12-29T17:00:00", time: POSITION_TIME, mat: "449017", codProduct: PRODUCT };
const row = ["18014", LAT_SAVED, LON_SAVED, DELAY_MIN, "11200", "11109", "2026-12-29T17:00:00", POSITION_TIME, "449017", PRODUCT];
trains = [{ ...train, p: "4" }, train];
await call("extra");
assert.deepEqual(written()[0].tr, [[...row, "4"], [...row, null]]);
assert.equal(written()[0].np, null, "a feed without the unpositioned list is not a zero");

const TORRELAVEGA_FEVE = [-3.99516, 43.400066];
const [nearLon, nearLat] = TORRELAVEGA_FEVE;
const SEA_LON = 2, SEA_LAT = 38, KM = 7.5, COORD_SCALE = 1e5;
const START = "2026-12-29T10:00:00.000+01:00", UPDATED = "2026-12-29T10:05:00.000+01:00";
const record = (id, lon, lat) => `<a:situationRecord xsi:type="a:VehicleObstruction" id="${id}" version="1">
  <a:situationRecordVersionTime>${UPDATED}</a:situationRecordVersionTime><b:overallStartTime>${START}</b:overallStartTime>
  <a:cause><a:causeType>vehicleObstruction</a:causeType><a:detailedCauseType><a:vehicleObstructionType>vehicleStuck</a:vehicleObstructionType></a:detailedCauseType></a:cause>
  <c:infrastructureDescriptor>onLevelCrossing</c:infrastructureDescriptor><c:roadName>N-1</c:roadName>
  <c:pointCoordinates><c:latitude>${lat}</c:latitude><c:longitude>${lon}</c:longitude></c:pointCoordinates><d:kilometerPoint>${KM}</d:kilometerPoint></a:situationRecord>`;
const situation = (id, ...records) => `<a:situation id="${id}"><a:overallSeverity>high</a:overallSeverity>${records.join("")}</a:situation>`;
const roadRow = (id, lon, lat) => ["near", id, UPDATED, START, null, "VehicleObstruction", "vehicleObstruction", "vehicleStuck", null, "N-1",
  "onLevelCrossing", [[Math.round(lat * COORD_SCALE), Math.round(lon * COORD_SCALE), KM]]];
const env = async (xml) => {
  roads = xml;
  const { code, body } = await call("env");
  return { code, dgt: written()[0].dgt, aemet: written()[0].aemet, error: body.errors.find((e) => e.startsWith("dgt:")) };
};
const near = situation("near", record("1", nearLon, nearLat), record("2", SEA_LON, SEA_LAT));
const far = situation("far", record("3", SEA_LON, SEA_LAT));
const others = { code: OK, aemet: [] };
assert.deepEqual(await env(`<z:payload>${far}${near}</z:payload>`),
  { ...others, dgt: [roadRow("1", nearLon, nearLat), roadRow("2", SEA_LON, SEA_LAT)], error: undefined });
assert.deepEqual(await env(`<z:payload>${far}</z:payload>`), { ...others, dgt: [], error: undefined });
assert.deepEqual(await env(`<z:payload>${near}`), { ...others, dgt: undefined, error: "dgt: not a complete DATEX II file" });

const METRES_PER_DEGREE = 111320, ERROR_M = 10, INSIDE_M = 209, OUTSIDE_M = 211;
const LINE_END = 2, MIDWAY = 1.5;
const eastward = { units_per_degree: 1, error_m: ERROR_M, lines: [[0, 0, 1, 0, 1, 0]] };
const isKept = (lon, lat) => roadsNearRail(`<z:payload>${situation("s", record("1", lon, lat))}</z:payload>`, eastward).length > 0;
assert.ok(isKept(MIDWAY, INSIDE_M / METRES_PER_DEGREE), "kept within 200 m plus the error of the lines");
assert.ok(!isKept(MIDWAY, OUTSIDE_M / METRES_PER_DEGREE));
assert.ok(isKept(LINE_END + INSIDE_M / METRES_PER_DEGREE, 0), "the steps of a line add up");
assert.ok(!isKept(LINE_END + OUTSIDE_M / METRES_PER_DEGREE, 0));
const railLines = JSON.parse(readFileSync(new URL("../data/rail-lines.json", import.meta.url)));
for (const key of ["source", "licence", "osm_date"]) assert.ok(railLines[key], `rail-lines.json carries its ${key}`);

delete process.env.GH_TOKEN;
const noToken = await call("stats");
assert.equal(noToken.code, SERVER_ERROR, "a missing GH_TOKEN must answer 500");
assert.equal(noToken.body.error, "GH_TOKEN not configured");

console.log("recorders ok");
