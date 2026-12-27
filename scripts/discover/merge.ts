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

/** Old machines come from many dealers, each with its own wording and catalogue numbers */
const VINTAGE_BRANDS = new Set(["cybex", "icarian", "bodymasters", "flex-fitness", "medx", "nebula", "universal", "strive", "paramount", "king-fitness"]);
const VINTAGE_SYNONYMS: [RegExp, string][] = [
  [/\b(strength vrs|total access|newer style|w rld|icarian|raise|combo|demo)\b/g, " "],
  [/\b(rotary torso|torso rotation)\b/g, "rotary torso"],
  [/\b(ab )?(abdominal crunch|crunch|abdominal)\b/g, "crunch"],
  [/\b(arm triceps?|triceps? arm|arm|triceps?) extension\b/g, "triceps extension"],
  [/\b(arm biceps?|biceps? arm|arm|biceps?) curl\b/g, "biceps curl"],
  [/\b(overhead shoulder|overhead|shoulder) press\b/g, "shoulder press"],
  [/\bglute kickback\b/g, "glute"],
  [/\b(assisted dip pull up|dip chin assist|chin dip)\b/g, "chin dip"],
  [/\blat pull\b/g, "pulldown"],
  [/\b(back|hyper) ?extension\b|\blow back\b/g, "back extension"],
  [/\b(hip and )?angled 45 degree\b/g, "45 degree"],
];

/** Same brand, series and wording (in any order) means the same machine, whichever dealer lists it. */
export function machineKey(m: { brandSlug: string; series?: string; name: string; loading?: string }): string {
  let s = `${m.series ?? ""} ${m.name}`.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const vintage = VINTAGE_BRANDS.has(m.brandSlug);
  for (const [re, to] of SYNONYMS) s = s.replace(re, to);
  if (vintage) {
    for (const [re, to] of VINTAGE_SYNONYMS) s = s.replace(re, to);
    // Catalogue numbers dealers add or leave out ("Torso Rotation 11190"); Bodymasters' name the machine
    if (m.brandSlug !== "bodymasters") s = s.replace(/\b(?:flt |ft |cw )?\d{3,5}[a-z]?\b/g, " ").replace(/\s+/g, " ").trim();
  }
  const words = [...new Set(s.split(" ").filter((w) => w && !NOISE.has(w)))].sort();
  // "Seated Leg Curl" and "Leg Curl" are different machines even though "seated" is usually noise
  if (/\bseated\b/.test(s) && /\b(curl|calf|row)\b/.test(s)) words.push("seated");
  if (vintage && m.loading === "plate") words.push("plate-loaded");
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
