// Builds data/rail-lines.json from the OpenStreetMap cache
import { readFileSync, writeFileSync } from "node:fs";
import { metresToEdge } from "../lib/road-incidents.js";

const CACHE = new URL("./.cache/overpass-es-rail.json", import.meta.url);
const OUTPUT = new URL("../data/rail-lines.json", import.meta.url);
const TOLERANCE_M = 10;
const ROUNDING_M = 1;
const UNITS_PER_DEGREE = 1e5;
const YARD_USAGES = new Set(["yard", "siding", "crossover", "crane", "test"]);

const isLineInUse = ({ service, usage, disused, abandoned }) =>
  !service && !YARD_USAGES.has(usage) && disused !== "yes" && abandoned !== "yes";

/** Joins the ways that share an end node into long lines. */
function joined(ways) {
  const byEnd = new Map();
  for (const way of ways) {
    for (const node of [way.nodes[0], way.nodes.at(-1)]) byEnd.set(node, [...(byEnd.get(node) ?? []), way]);
  }
  const used = new Set();
  const extend = (points, end) => {
    for (let next; (next = byEnd.get(end).find((way) => !used.has(way)));) {
      used.add(next);
      const forward = next.nodes[0] === end;
      points.push(...(forward ? next.points : [...next.points].reverse()).slice(1));
      end = forward ? next.nodes.at(-1) : next.nodes[0];
    }
    return points;
  };
  return ways.flatMap((way) => {
    if (used.has(way)) return [];
    used.add(way);
    const onward = extend([...way.points], way.nodes.at(-1));
    return [extend(onward.reverse(), way.nodes[0])];
  });
}

/** Douglas-Peucker: every point stays within TOLERANCE_M of the result. */
function simplified(points) {
  const first = points[0], last = points.at(-1);
  let farthest = 0, split = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const metres = metresToEdge(points[i], first, last);
    if (metres > farthest) [farthest, split] = [metres, i];
  }
  if (farthest <= TOLERANCE_M) return [first, last];
  return [...simplified(points.slice(0, split + 1)), ...simplified(points.slice(split)).slice(1)];
}

function steps(points) {
  const units = points.map((point) => point.map((degrees) => Math.round(degrees * UNITS_PER_DEGREE)));
  return units.flatMap(([lon, lat], i) => (i ? [lon - units[i - 1][0], lat - units[i - 1][1]] : [lon, lat]));
}

const { elements, osm3s } = JSON.parse(readFileSync(CACHE, "utf8"));
const ways = elements.filter(({ tags }) => isLineInUse(tags))
  .map(({ nodes, geometry }) => ({ nodes, points: geometry.map(({ lon, lat }) => [lon, lat]) }));
const lines = joined(ways).map((points) => steps(simplified(points)));
const json = JSON.stringify({
  source: "OpenStreetMap contributors",
  licence: "ODbL 1.0",
  osm_date: osm3s.timestamp_osm_base,
  content: "railway=rail and narrow_gauge in Spain; no metro, tram, service track, yard or disused line",
  format: "each line: lon, lat, then the step to each next point, in units",
  units_per_degree: UNITS_PER_DEGREE,
  error_m: TOLERANCE_M + ROUNDING_M,
  lines,
});
writeFileSync(OUTPUT, json);
console.error(`${new Date().toISOString().slice(11, 19)} [devlog] build-rail-lines.done elements=${elements.length} ways=${ways.length} lines=${lines.length} points=${lines.flat().length / 2} bytes=${json.length}`);
