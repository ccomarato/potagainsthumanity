/**
 * One-off backfill: fill web_events latitude/longitude for rows
 * recorded before coordinates were captured, by geocoding their
 * stored place names (city+region+country, then region+country,
 * then country centroid) via Nominatim. Idempotent: only fills
 * NULL latitude. Reads DATABASE_URL_UNPOOLED from ../.env.local;
 * never prints it. Run manually, never on boot:
 *   node scripts/backfill-geo.mjs
 */
import fs from "fs";

const env = Object.fromEntries(
  fs
    .readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = new URL(env.DATABASE_URL_UNPOOLED);
const sql = async (query, params = []) => {
  const r = await fetch(`https://${url.hostname}/sql`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Neon-Connection-String": env.DATABASE_URL_UNPOOLED,
    },
    body: JSON.stringify({ query, params }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(JSON.stringify(j).slice(0, 300));
  return j.rows;
};

await sql(
  `ALTER TABLE potcontent.web_events
     ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
     ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION`,
);
const combos = await sql(
  `SELECT country, region, city, COUNT(*)::int AS n
   FROM potcontent.web_events
   WHERE country IS NOT NULL AND latitude IS NULL
   GROUP BY country, region, city ORDER BY n DESC`,
);
console.log("combos to fill:", JSON.stringify(combos));

const geocode = async (q) => {
  const r = await fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`,
    {
      headers: {
        "User-Agent":
          "PoT-Against-Humanity-analytics-backfill/1.0 (pot.webswerve.com)",
      },
    },
  );
  if (!r.ok) throw new Error(`nominatim ${r.status}`);
  const j = await r.json();
  return j[0]
    ? { lat: Number(j[0].lat), lon: Number(j[0].lon), display: j[0].display_name }
    : null;
};

let filledRows = 0;
let filledCombos = 0;
const unresolved = [];
for (const c of combos) {
  const tries = [
    [c.city, c.region, c.country].filter(Boolean).join(", "),
    [c.region, c.country].filter(Boolean).join(", "),
    c.country,
  ].filter((v, i, a) => v && a.indexOf(v) === i);
  let hit = null;
  let used = null;
  for (const q of tries) {
    hit = await geocode(q);
    used = q;
    await new Promise((r) => setTimeout(r, 1100)); // Nominatim rate limit
    if (hit) break;
  }
  if (!hit) {
    unresolved.push(c);
    continue;
  }
  const rows = await sql(
    `UPDATE potcontent.web_events SET latitude=$1, longitude=$2
     WHERE latitude IS NULL
       AND country IS NOT DISTINCT FROM $3
       AND region IS NOT DISTINCT FROM $4
       AND city IS NOT DISTINCT FROM $5
     RETURNING id`,
    [hit.lat, hit.lon, c.country, c.region, c.city],
  );
  console.log(`filled ${rows.length} rows: ${used} -> ${hit.lat}, ${hit.lon}`);
  filledRows += rows.length;
  filledCombos++;
}
console.log(
  `done: ${filledCombos}/${combos.length} combos, ${filledRows} rows filled, unresolved: ${JSON.stringify(unresolved)}`,
);
