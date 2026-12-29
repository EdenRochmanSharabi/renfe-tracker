// Offline check of the narrative charts and of the foreign station labels
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import vm from "node:vm";

const SETTLE_MS = 20;
const FIRST_YEAR = 2015;
const LAST_YEAR = 2024;
const NOT_FOUND = 404;

const log = (point, facts) => console.error(`${new Date().toISOString().slice(11, 19)} [devlog] test-web.${point} ${facts}`);

const load = (files, stubs) => {
  const quiet = { warn() {}, debug: console.error };
  const context = vm.createContext({ console: quiet, AbortController, setTimeout, clearTimeout, performance, ...stubs });
  context.window = context;
  for (const file of files) vm.runInContext(readFileSync(new URL(`../js/${file}`, import.meta.url), "utf8"), context);
  return context;
};

const published = JSON.parse(readFileSync(new URL("../data/narrative.json", import.meta.url), "utf8"));
const seriesKeys = Object.keys(published);
assert.deepEqual(seriesKeys, ["punctuality", "investment", "network", "passengers"]);
for (const { name, data } of seriesKeys.flatMap((key) => published[key].series)) {
  assert.ok(data.some(({ value }) => value !== null), `${name}: has values`);
  for (const [i, { year, value, source_url }] of data.entries()) {
    assert.ok(i === 0 || year > data[i - 1].year, `${name} ${year}: years increase`);
    if (value !== null) assert.match(source_url, /^https:/, `${name} ${year}: has a source`);
  }
}

const offline = async () => { throw new Error("offline"); };
const drawNarrative = async (fetchDeaths, fetchSeries = offline) => {
  const boxes = {}, charts = {};
  const document = {
    readyState: "complete",
    getElementById: (id) => ({ id, parentNode: boxes[id] ??= { textContent: "" } }),
  };
  class Chart { constructor(canvas, config) { charts[canvas.id] = config.data; } }
  const fetch = (url) => (url === "data/narrative.json" ? fetchSeries() : fetchDeaths());
  load(["data.js", "narrative.js"], { document, Chart, fetch });
  await sleep(SETTLE_MS);
  const messages = seriesKeys.map((key) => boxes[`chart-${key}`]?.textContent);
  log("drawNarrative.done", `charts=${Object.keys(charts).length} messages=${messages.filter(Boolean).length}`);
  return { charts, messages, deaths: charts["chart-accidents"], message: boxes["chart-accidents"].textContent };
};

const killed = { dataset: "tran_sf_railvi", accident: "TOTAL", victim: "KIL", pers_cat: "TOTAL", year: FIRST_YEAR, value: 5 };
const rows = [
  { ...killed, year: LAST_YEAR, value: 7 },
  killed,
  { ...killed, year: FIRST_YEAR - 1 },
  { ...killed, year: LAST_YEAR + 1 },
  { ...killed, dataset: "tran_sf_railac" },
  { ...killed, accident: "COLLIS" },
  { ...killed, victim: "INJ_SRL" },
  { ...killed, pers_cat: "PAS" },
];
const drawn = await drawNarrative(async () => Response.json({ rows }));
assert.deepEqual([...drawn.deaths.labels], [String(FIRST_YEAR), String(LAST_YEAR)]);
assert.deepEqual([...drawn.deaths.datasets[0].data], [5, 7]);
assert.equal(drawn.message, "");
assert.equal(Object.keys(drawn.charts).length, 1, "without series only the deaths are drawn");
for (const message of drawn.messages) assert.match(message, /No se han podido cargar/);

const NULL_YEAR = FIRST_YEAR + 1;
const ABSENT_YEAR = NULL_YEAR + 1;
const END_YEAR = ABSENT_YEAR + 1;
const stub = structuredClone(published);
const stubValues = seriesKeys.flatMap((key) => stub[key].series.map((series, i) => {
  series.data = [
    { year: FIRST_YEAR - 1, value: null },
    { year: FIRST_YEAR, value: i },
    { year: NULL_YEAR, value: null },
    { year: END_YEAR, value: i + 1 },
  ];
  return [i, null, null, i + 1];
}));
const drawStub = () => drawNarrative(offline, async () => Response.json(stub));
const stubbed = await drawStub();
const drawnSeries = seriesKeys.map((key) => stubbed.charts[`chart-${key}`]);
const stubYears = [FIRST_YEAR, NULL_YEAR, ABSENT_YEAR, END_YEAR].map(String);
log("series.drawn", `charts=${drawnSeries.length} series=${stubValues.length}`);
for (const { labels } of drawnSeries) assert.deepEqual([...labels], stubYears);
assert.deepEqual(drawnSeries.flatMap(({ datasets }) => datasets.map(({ data }) => [...data])), stubValues);
assert.deepEqual(stubbed.messages, seriesKeys.map(() => ""));
assert.match(stubbed.message, /No se han podido cargar/, "the deaths fail on their own");

for (const key of seriesKeys) stub[key].series.reverse();
const reordered = await drawStub();
assert.deepEqual(structuredClone(reordered.charts), structuredClone(stubbed.charts), "series are found by name");

const failures = {
  "network error": offline,
  "HTTP error": async () => new Response("", { status: NOT_FOUND }),
  "no matching row": async () => Response.json({ rows: [] }),
};
for (const [name, fetch] of Object.entries(failures)) {
  const failed = await drawNarrative(fetch);
  assert.equal(failed.deaths, undefined, name);
  assert.match(failed.message, /No se han podido cargar/, name);
}

const sources = {}, handlers = {};
const anything = new Proxy(function () {}, { get: () => anything, apply: () => anything });
const mapStub = {
  on: (event, handler) => { handlers[event] = handler; },
  addSource: (id, { data }) => { sources[id] = { data, setData(next) { this.data = next; } }; },
  getSource: (id) => sources[id],
};
const maplibregl = {
  Map: function () { return new Proxy(mapStub, { get: (stub, key) => stub[key] ?? anything }); },
  NavigationControl: class {},
  Popup: class {},
};
const stations = {
  x1: { lat: 1, lon: 1, foreign: true, name: "Hendaya" },
  x2: { lat: 2, lon: 2, foreign: true },
};
const fetch = async () => Response.json({ segments: {}, stations });
const { RENFE } = load(["stations.js", "data.js", "map.js"], { maplibregl, fetch, requestAnimationFrame() {} });
RENFE.Map.init("map", () => {});
handlers["style.load"]();
await sleep(SETTLE_MS);
const labels = sources.stations.data.features.map((feature) => feature.properties.name);
log("map.labels", `n=${labels.length}`);
assert.ok(labels.includes("Hendaya"), "a foreign station shows the name of the rail network");
assert.ok(!labels.some((label) => label.startsWith("Estación x")), "a code is never a label");
console.log("web: ok");
