const RAIL_DISTANCE_M = 200;
const METRES_PER_DEGREE = 111320;
const COORD_SCALE = 1e5;
const TAIL_CHARS = 200;
const NS = "(?:[\\w.-]+:)?";
const open = (name) => `<${NS}${name}(?:\\s[^>]*)?>`;
const element = (name) => new RegExp(`<${NS}${name}(\\s[^>]*)?>([\\s\\S]*?)</${NS}${name}>`, "g");
const SITUATION = element("situation");
const RECORD = element("situationRecord");
const POINT = new RegExp(open("pointCoordinates"));
const END = new RegExp(`</${NS}payload>\\s*$`);

const text = (xml, name) => xml.match(new RegExp(open(name) + "([^<]*)"))?.[1].trim() || null;
const attribute = (attrs, name) => attrs?.match(new RegExp(`\\s${NS}${name}="([^"]*)"`))?.[1] ?? null;
const pointsOf = (xml) => xml.split(POINT).slice(1).map((part) => {
  const km = text(part, "kilometerPoint");
  return { lat: parseFloat(text(part, "latitude")), lon: parseFloat(text(part, "longitude")), km: km && Number(km) };
});

export function metresToEdge([lon, lat], a, b) {
  const metresPerLon = METRES_PER_DEGREE * Math.cos(lat * Math.PI / 180);
  const ax = (a[0] - lon) * metresPerLon, ay = (a[1] - lat) * METRES_PER_DEGREE;
  const dx = (b[0] - a[0]) * metresPerLon, dy = (b[1] - a[1]) * METRES_PER_DEGREE;
  const along = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + along * dx, ay + along * dy);
}

function pointsFrom(steps, unitsPerDegree) {
  const points = [];
  let lon = 0, lat = 0;
  for (let i = 0; i < steps.length; i += 2) {
    points.push([(lon += steps[i]) / unitsPerDegree, (lat += steps[i + 1]) / unitsPerDegree]);
  }
  return points;
}

function railIndex(network) {
  const reachM = RAIL_DISTANCE_M + network.error_m;
  const lines = network.lines.map((steps) => {
    const line = pointsFrom(steps, network.units_per_degree);
    const lons = line.map(([lon]) => lon), lats = line.map(([, lat]) => lat);
    return { line, west: Math.min(...lons), east: Math.max(...lons), south: Math.min(...lats), north: Math.max(...lats) };
  });
  return ({ lat, lon }) => {
    const dLat = reachM / METRES_PER_DEGREE, dLon = dLat / Math.cos(lat * Math.PI / 180);
    return lines.some(({ line, west, east, south, north }) =>
      lon >= west - dLon && lon <= east + dLon && lat >= south - dLat && lat <= north + dLat
      && line.some((b, i) => i > 0 && metresToEdge([lon, lat], line[i - 1], b) <= reachM));
  };
}

function rowOf(situationId, attrs, xml) {
  const detail = xml.split(new RegExp(open("detailedCauseType")))[1];
  return Object.values({
    situation: situationId,
    record: attribute(attrs, "id"),
    updated: text(xml, "situationRecordVersionTime"),
    start: text(xml, "overallStartTime"),
    end: text(xml, "overallEndTime"),
    type: attribute(attrs, "type")?.split(":").pop() ?? null,
    cause: text(xml, "causeType"),
    detail: detail?.match(/^\s*<[^>]*>([^<]*)/)?.[1].trim() || null,
    severity: text(xml, "severity"),
    road: text(xml, "roadName"),
    place: text(xml, "infrastructureDescriptor"),
    points: pointsOf(xml).map(({ lat, lon, km }) => [Math.round(lat * COORD_SCALE), Math.round(lon * COORD_SCALE), km]),
  });
}

/** Rows of the DATEX II situations with a point near data/rail-lines.json. */
export function roadsNearRail(xml, network) {
  const started = performance.now();
  if (!END.test(xml.slice(-TAIL_CHARS))) throw new Error("not a complete DATEX II file");
  const isNear = railIndex(network);
  const rows = [];
  let found = 0, located = 0, kept = 0;
  for (const [, attrs, body] of xml.matchAll(SITUATION)) {
    const points = pointsOf(body);
    found++;
    if (points.some(({ lat, lon }) => Number.isFinite(lat + lon))) located++;
    if (!points.some(isNear)) continue;
    kept++;
    for (const [, recordAttrs, record] of body.matchAll(RECORD)) rows.push(rowOf(attribute(attrs, "id"), recordAttrs, record));
  }
  console.error(`${new Date().toISOString().slice(11, 19)} [devlog] road-incidents.roadsNearRail.done chars=${xml.length} found=${found} located=${located} kept=${kept} rows=${rows.length} ms=${Math.round(performance.now() - started)}`);
  if (found && !located) throw new Error("no situation has coordinates");
  return rows;
}
