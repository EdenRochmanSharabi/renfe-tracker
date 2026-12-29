import { Redis } from "@upstash/redis";

let redis = null;
function getRedis() {
  if (!redis && process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
    redis = new Redis({
      url: process.env.KV_REST_API_URL,
      token: process.env.KV_REST_API_TOKEN,
    });
  }
  return redis;
}

function computeStats(trains) {
  const delayed = trains.filter(t => t.delay >= 1);
  return {
    total: trains.length,
    delayed: delayed.length,
    avgDelay: delayed.length
      ? +(delayed.reduce((s, t) => s + t.delay, 0) / delayed.length).toFixed(1)
      : 0,
    maxDelay: trains.reduce((m, t) => Math.max(m, t.delay), 0),
    pctDelayed: trains.length
      ? +(delayed.length / trains.length * 100).toFixed(1)
      : 0,
  };
}

function computeRouteStats(trains) {
  const byRoute = {};
  for (const t of trains) {
    const key = t.origin + "-" + t.destination;
    if (!byRoute[key]) byRoute[key] = { delays: [], origin: t.origin, destination: t.destination };
    byRoute[key].delays.push(t.delay);
  }
  const routes = [];
  for (const key in byRoute) {
    const r = byRoute[key];
    if (r.delays.length < 1) continue;
    const del = r.delays.filter(d => d >= 1);
    routes.push({
      route: key,
      o: r.origin,
      d: r.destination,
      n: r.delays.length,
      avg: del.length ? +(del.reduce((s, d) => s + d, 0) / del.length).toFixed(1) : 0,
      max: Math.max(...r.delays),
      pct: +(del.length / r.delays.length * 100).toFixed(1),
    });
  }
  return routes;
}

function parseTrains(data) {
  const trains = [];
  for (const t of (data.trenes || [])) {
    const lat = Number(t.latitud);
    const lon = Number(t.longitud);
    if (!isFinite(lat) || !isFinite(lon)) continue;
    const delay = parseInt(t.ultRetraso, 10);
    trains.push({
      id: String(t.codComercial || t.codCirculacion || ""),
      delay: isFinite(delay) ? delay : 0,
      origin: String(t.codOrigen || ""),
      destination: String(t.codDestino || ""),
    });
  }
  return trains;
}

const CRON_PERIOD_MS = 5 * 60 * 1000;
const CRON_JITTER_MS = 30 * 1000;
const STATS_INTERVAL_MS = CRON_PERIOD_MS - CRON_JITTER_MS;
let lastAttempt = 0; // per-instance: skips the lock SET on most polls

async function recordStats(kv, data) {
  try {
    const now = Date.now();
    if (now - lastAttempt < STATS_INTERVAL_MS) return;
    lastAttempt = now;
    const locked = await kv.set("stats_lock", now, { nx: true, px: STATS_INTERVAL_MS });
    console.error(`${new Date().toISOString().slice(11, 19)} [devlog] fleet.recordStats.lock acquired=${Boolean(locked)}`);
    if (!locked) return;

    const trains = parseTrains(data);
    if (!trains.length) return;
    const stats = computeStats(trains);
    const ts = Math.floor(now / 1000);

    const pipeline = kv.pipeline();
    pipeline.zadd("delay_stats", { score: ts, member: JSON.stringify({ ts, ...stats }) });

    // Distribution histogram (accumulate forever)
    let d0 = 0, d1 = 0, d2 = 0, d3 = 0, d4 = 0;
    for (const t of trains) {
      if (t.delay < 1) d0++;
      else if (t.delay <= 5) d1++;
      else if (t.delay <= 15) d2++;
      else if (t.delay <= 30) d3++;
      else d4++;
    }
    pipeline.hincrby("dist:all", "ontime", d0);
    pipeline.hincrby("dist:all", "low", d1);
    pipeline.hincrby("dist:all", "med", d2);
    pipeline.hincrby("dist:all", "high", d3);
    pipeline.hincrby("dist:all", "extreme", d4);

    // Route summary + per-route aggregates, hourly (ragg:* writes were most of the Redis budget)
    const lastRouteTs = await kv.get("last_routes_ts");
    if (!lastRouteTs || now - Number(lastRouteTs) > 55 * 60 * 1000) {
      const routes = computeRouteStats(trains);
      pipeline.zadd("route_stats", { score: ts, member: JSON.stringify({ ts, routes }) });
      pipeline.set("last_routes_ts", now);
      const routeAgg = {};
      for (const t of trains) {
        const key = t.origin + "-" + t.destination;
        const r = routeAgg[key] || (routeAgg[key] = { n: 0, delayed: 0, sum: 0 });
        r.n++;
        if (t.delay >= 1) { r.delayed++; r.sum += t.delay; }
      }
      for (const key in routeAgg) {
        const r = routeAgg[key];
        pipeline.hincrby("ragg:" + key, "n", r.n);
        pipeline.hincrby("ragg:" + key, "delayed", r.delayed);
        pipeline.hincrby("ragg:" + key, "sum", r.sum);
      }
    }

    // Prune data older than 1 year
    const oneYearAgo = ts - 365 * 86400;
    pipeline.zremrangebyscore("delay_stats", 0, oneYearAgo);
    pipeline.zremrangebyscore("route_stats", 0, oneYearAgo);

    await pipeline.exec();
  } catch (err) {
    console.warn("Stats recording failed:", err.message);
  }
}

export default async function handler(req, res) {
  try {
    const resp = await fetch(
      "https://tiempo-real.largorecorrido.renfe.com/renfe-visor/flotaLD.json",
      { headers: { "Accept": "application/json" }, signal: AbortSignal.timeout(15000) }
    );
    if (!resp.ok) return res.status(resp.status).json({ error: "upstream " + resp.status });
    const data = await resp.json();

    const kv = getRedis();
    if (kv) {
      await recordStats(kv, data);
    }

    res.setHeader("Cache-Control", "public, max-age=10, s-maxage=10");
    res.setHeader("Access-Control-Allow-Origin", "*");
    return res.status(200).json(data);
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
}
