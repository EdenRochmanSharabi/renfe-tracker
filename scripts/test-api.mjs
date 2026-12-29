// Offline check of the fleet and history APIs and of the dashboard script
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const REDIS_URL = "https://redis.test";
const DASH_TOKEN = "test-dash";
const OK = 200;
const UNAUTHORIZED = 401;
const SECOND_MS = 1000;
const MINUTE_MS = 60 * SECOND_MS;
const EARLY_CRON_MS = 5 * MINUTE_MS - 2 * SECOND_MS;
const TRAIN = { latitud: "0", longitud: "0", ultRetraso: "3", codOrigen: "a", codDestino: "b" };
const PRIVATE = "private, no-store";
const PUBLIC = "public, max-age=60, s-maxage=60";
process.env.KV_REST_API_URL = REDIS_URL;
process.env.KV_REST_API_TOKEN = "test-kv";
process.env.DASH_TOKEN = DASH_TOKEN;

let now = Date.parse("2027-01-01T10:00:00Z");
Date.now = () => now;

let snapshots = 0, lockExpiry = 0;
const redisCommand = ([name, key, ...args]) => {
  const command = name.toLowerCase();
  if (command === "zadd" && key === "delay_stats") snapshots++;
  if (command === "zrange" || command === "hgetall") return [];
  if (command === "get") return null;
  if (command !== "set" || key !== "stats_lock") return 1;
  const options = args.map((arg) => String(arg).toLowerCase());
  assert.ok(options.includes("nx"), "the lock must be set with NX");
  if (now < lockExpiry) return null;
  lockExpiry = now + Number(options[options.indexOf("px") + 1]);
  return "OK";
};
globalThis.fetch = async (url, options = {}) => {
  if (url.endsWith("flotaLD.json")) return Response.json({ trenes: [TRAIN] });
  assert.ok(url.startsWith(REDIS_URL), "unexpected request to " + url);
  const body = JSON.parse(options.body);
  return Response.json(Array.isArray(body[0])
    ? body.map((command) => ({ result: redisCommand(command) }))
    : { result: redisCommand(body) });
};

const call = async (handler, query = {}, headers = {}) => {
  const out = { headers: {} };
  const res = {
    setHeader: (name, value) => { out.headers[name] = value; },
    status: (code) => ({ json: (body) => Object.assign(out, { code, body }) }),
  };
  await handler({ query, headers }, res);
  console.error(`${new Date().toISOString().slice(11, 19)} [devlog] test-api.call.done code=${out.code} snapshots=${snapshots}`);
  return out;
};

const { default: fleet } = await import("../api/fleet.js");
const { default: otherInstance } = await import("../api/fleet.js?instance=other");
await call(fleet);
const first = snapshots;
assert.equal(first, 1);
now += EARLY_CRON_MS;
await call(fleet);
const second = snapshots;
assert.equal(second, first + 1, "a cron call 2 s early must record");
now += MINUTE_MS;
await call(fleet);
assert.equal(snapshots, second, "a call 1 minute later must not record");
await call(otherInstance);
assert.equal(snapshots, second, "a lock held by another instance must block");

const { default: history } = await import("../api/history.js");
const good = await call(history, { type: "analytics" }, { "x-dash-token": DASH_TOKEN });
assert.equal(good.code, OK);
assert.equal(good.headers["Cache-Control"], PRIVATE);
const bad = await call(history, { type: "analytics" }, { "x-dash-token": "wrong" });
assert.equal(bad.code, UNAUTHORIZED);
assert.equal(bad.headers["Cache-Control"], PRIVATE);
const stats = await call(history, { type: "stats" });
assert.equal(stats.code, OK);
assert.equal(stats.headers["Cache-Control"], PUBLIC);

const elements = {}, charts = new Map();
class Chart {
  static defaults = { font: {}, plugins: { tooltip: {} }, animation: {} };
  static getChart(canvas) { return charts.get(canvas); }
  constructor(canvas) {
    assert.ok(!charts.has(canvas), "Canvas is already in use");
    charts.set(canvas, this);
    this.destroy = () => charts.delete(canvas);
  }
}
const newElement = () => ({ querySelector: newElement });
const document = { getElementById: (id) => (elements[id] ??= newElement()), createElement: newElement };
let answer, refresh;
const page = readFileSync(new URL("../dashboard.html", import.meta.url), "utf8");
const script = page.slice(page.lastIndexOf("<script>") + "<script>".length, page.lastIndexOf("</script>"));
const load = async (status, body) => {
  answer = Response.json(body, { status });
  document.getElementById("refresh-ts").textContent = "";
  if (refresh) refresh();
  else vm.runInNewContext(script, {
    Chart, document, URLSearchParams, window: { location: { search: "" } },
    console: { error() {} }, fetch: async () => answer, setInterval: (fn) => { refresh = fn; },
  });
  await new Promise((resolve) => setTimeout(resolve));
  const note = elements["refresh-ts"].textContent;
  console.error(`${new Date().toISOString().slice(11, 19)} [devlog] test-api.load.done status=${status} note=${note}`);
  return note;
};
assert.match(await load(OK, { data: { totalVisits: 1 } }), /^Actualizado/);
assert.match(await load(OK, { data: { totalVisits: 2 } }), /^Actualizado/, "a refresh must redraw the charts");
assert.match(await load(UNAUTHORIZED, { error: "unauthorized" }), /token no válido/);
assert.equal(elements["kpi-total"].textContent, "2", "an error must leave the figures alone");

console.log("api ok");
