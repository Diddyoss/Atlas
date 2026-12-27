import type { Equipment } from "../../lib/types";

/** Words that vary between dealers for the same machine */
const NOISE = new Set(["machine", "the", "and", "with", "loaded", "plate", "seated", "station", "k1"]);
/** Dealers' spellings of the same movement */
const SYNONYMS: [RegExp, string][] = [
  [/\b(hip )?(abductor|abduktor|abduction|outer thigh)\b/g, "abductor"],
  [/\b(hip )?(adductor|adduction|inner thigh)\b/g, "adductor"],
  [/\b(abdominal|ab) (crunch|crunches)\b/g, "crunch"],
  [/\blat (pull ?down|machine)\b/g, "pulldown"],
  [/\bpull down\b/g, "pulldown"],
  [/\bleg curling\b/g, "leg curl"],
  [/\bpectoral pec fly\b/g, "pectoral"],
  [/\brotary torso rotation\b/g, "rotary torso"],
  [/\b(easy chin dip|chin dip assist)\b/g, "chin dip"],
  [/\bradiant functional trainer\b/g, "radiant"],
  [/\bchest incline\b/g, "incline chest"],
  [/\barm (tricep )?extension\b/g, "triceps extension"],
];

/** Same brand, series and wording (in any order) means the same machine, whichever dealer lists it. */
export function machineKey(m: { brandSlug: string; series?: string; name: string }): string {
  let s = `${m.series ?? ""} ${m.name}`.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  for (const [re, to] of SYNONYMS) s = s.replace(re, to);
  const words = [...new Set(s.split(" ").filter((w) => w && !NOISE.has(w)))].sort();
  // "Seated Leg Curl" and "Leg Curl" are different machines even though "seated" is usually noise
  if (/\bseated\b/.test(s) && /\b(curl|calf|row)\b/.test(s)) words.push("seated");
  return `${m.brandSlug}|${words.join(" ")}`;
}

/** Add a price (and photo) from a new listing to a machine we already have, never replacing what's there. */
export function fillGaps(existing: Equipment, extra: { listPrice?: Equipment["listPrice"]; image?: Equipment["images"][number] }): Equipment {
  return {
    ...existing,
    listPrice: existing.listPrice ?? extra.listPrice,
    images: existing.images.length || !extra.image ? existing.images : [extra.image],
  };
}
