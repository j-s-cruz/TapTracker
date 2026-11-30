import { connection } from "next/server";

// TEMPORARY, never merged: which time zone rules does Vercel's function runtime have? Reads no
// database, secrets or user data. Canada's regions, including ones whose rules changed in 2026.
const REGIONS = [
  "America/Vancouver",
  "America/Yellowknife",
  "America/Edmonton",
  "America/Regina",
  "America/Winnipeg",
  "America/Toronto",
  "America/Halifax",
];

export async function GET() {
  await connection();
  const at = new Date("2027-01-15T18:00:00Z");
  return Response.json({
    node: process.version,
    timeZoneData: process.versions.tz,
    icu: process.versions.icu,
    offsetsOn: "2027-01-15",
    offsets: Object.fromEntries(
      REGIONS.map((timeZone) => [
        timeZone,
        new Intl.DateTimeFormat("en-US", {
          timeZone,
          timeZoneName: "longOffset",
        })
          .formatToParts(at)
          .find((part) => part.type === "timeZoneName")?.value,
      ]),
    ),
  });
}
