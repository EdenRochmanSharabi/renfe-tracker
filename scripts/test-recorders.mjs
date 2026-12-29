// Offline check of the regional, stats and context recorders (stubbed)
import assert from "node:assert/strict";
process.env.CRON_SECRET = "test-secret";
const { default: handler } = await import("../api/record.js");

const CRON_STEP_MINUTES = 5;
const MINUTES_PER_HOUR = 60;
const MS_PER_MINUTE = 60000;
const ET_RUNS_PER_HOUR = 4;
const OK = 200;
const SERVER_ERROR = 500;
const FEED_DOWN = 503;
const BAD_GATEWAY = 502;
const READ_ATTEMPTS = 3;
const WEATHER = "api.open-meteo.com";
const GITHUB = "https://api.github.com/";

const RealDate = Date;
const atMinute = (minute) => RealDate.parse("2027-01-01T10:00:00Z") + minute * MS_PER_MINUTE;
let now = atMinute(0);
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [now])); }
};

let requests = [], rawStatus = OK, trains = [], weatherFailures = 0;
globalThis.fetch = async (url, options = {}) => {
  requests.push({ url, ...options });
  if (options.method === "PUT") return Response.json({});
  if (url.startsWith(GITHUB)) return Response.json({}, { status: 404 });
  if (url.endsWith("flotaLD.json")) return Response.json({ trenes: trains }, { status: rawStatus });
  if (url.includes(WEATHER)) {
    if (!weatherFailures) return Response.json([{ current: { time: "2027-01-01T10:00" } }]);
    if (weatherFailures-- % 2) throw new TypeError("fetch failed");
    return Response.json({}, { status: FEED_DOWN });
  }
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
delete process.env.GH_TOKEN;
const noToken = await call("stats");
assert.equal(noToken.code, SERVER_ERROR, "a missing GH_TOKEN must answer 500");
assert.equal(noToken.body.error, "GH_TOKEN not configured");

console.log("recorders ok");
