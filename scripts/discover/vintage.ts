import type { Loading, Movement } from "../../lib/types";
import { fetchJson } from "../scrape/http";
import { classify, tidyName } from "./classify";
import { machineKey } from "./merge";
import { shopifyAll, wooAll, type Raw, type Source } from "./sources";

/**
 * Old-school machines from dealers in used and refurbished gym equipment. Their makers are gone or no
 * longer list them, so a dealer's photo and price are the best record there is. Dealers describe the same
 * machine differently each time one passes through, so listings are cleaned, then merged into one machine.
 */

const BRANDS: [RegExp, string][] = [
  // Arsenal took over Nebula's designs; those machines are Arsenal's, not vintage Nebula
  [/arsenal/i, ""],
  [/hammer strength|ivanko|iron grip|american barbell|life fitness/i, ""],
  // Star Trac and Nautilus sold Flex Fitness's machines after buying it
  [/flex fitness/i, "flex-fitness"],
  [/body ?masters?/i, "bodymasters"],
  [/med ?x\b/i, "medx"],
  [/nebula/i, "nebula"],
  [/icarian/i, "icarian"],
  [/^universal\b/i, "universal"],
  [/cybex/i, "cybex"],
  [/nautilus/i, "nautilus"],
  // Strive became Prime, and dealers use both names. These listings show a Prime badge in their photos,
  // so they are current Prime machines; the two flat-and-incline presses are real Strives despite the title.
  [/prime strive(?!.*horizontal flat)|strive.*\bdemo\b|strive \(prime\).*leg extension/i, ""],
  [/\bstrive\b/i, "strive"],
  [/\bparamount\b/i, "paramount"],
  [/^king\b/i, "king-fitness"],
];
export const vintageBrand = (title: string): string | undefined => BRANDS.find(([re]) => re.test(title))?.[1] || undefined;

/** Several machines sold as one lot, storage, cardio and small parts */
const NOT_ONE_MACHINE =
  /matching pair|\bpair\b|circuit|\d+ units?\b|package|\bset\b|plate tree|dumbbell|stepper|step ?mill|climber|arc trainer|treadmill|\bbikes?\b|elliptical|wrist|utility chair|\bneck\b(?!.*pull)|super stretch|\bpart\b|console|replacement|stool/i;

/** Lines printed on the machine. The first match wins, so longer names come first. */
const LINES: Record<string, [RegExp, string][]> = {
  cybex: [
    [/\beagle\b/i, "Eagle"],
    [/\bclass(ic)?\b/i, "Classic"],
    [/\bgalileo\b/i, "Galileo"],
    [/\bprestige\b/i, "Prestige"],
    [/\bbravo\b/i, "Bravo"],
    [/\bvr3\b/i, "VR3"],
    [/\bvr2\b/i, "VR2"],
    [/\bvr1\b/i, "VR1"],
    [/\bvr\b/i, "VR"],
    [/\badvanced\b/i, "Advanced"],
    [/\bmodular\b/i, "Modular"],
  ],
  nautilus: [
    [/\bnitro plus\b/i, "Nitro Plus"],
    [/\b(nitro )?evo\b/i, "Nitro Evo"],
    [/\bnitro( line)?\b/i, "Nitro"],
    [/\b2st\b/i, "2ST"],
    [/\bone\b/i, "One"],
    [/\bx-?pload\b/i, "XPLOAD"],
    [/\bpower plus\b/i, "Power Plus"],
    [/\bnext gen(eration)?\b/i, "Next Generation"],
    [/\b(gen (1|ii)|(1st|first) gen(eration)?)\b|chain driven|\bog\b|\bvintage\b/i, "Original Nautilus"],
  ],
  icarian: [[/\bfli(te|ght)\b/i, "Flite"]],
  "flex-fitness": [[/\bleverage\b/i, "Leverage"]],
  medx: [[/\bavenger\b/i, "Avenger"]],
  paramount: [[/\b(advanced )?rotary\b.*(technology|\bart\b)|\brotary (chest|incline|lat|shoulder|upper)/i, "Advanced Rotary Technology"]],
  bodymasters: [
    [/\bcx\b/i, "CX"],
    [/\bmd ?\d/i, "MD"],
    [/\b(ps ?\d|power systems)/i, "Power Systems"],
  ],
};

const WEIGHTS: RegExp[] = [
  // Everything after "w/" is an option or the stack weight ("w / 300 Lb Stack", "w/Swivel Handles")
  /\s+w\s*\/.*$/i,
  /\s+w ?\d{3}\b.*$/i,
  /\s+w\s.*$/i,
  /\b\d{3}\s*lbs?\.?(\s+(heavy\s+)?stacks?)?\s*!?.*$/i,
];

/** Condition, sales talk, options and construction notes that differ from listing to listing */
const TALK: RegExp[] = [
  ...WEIGHTS,
  /\b(on wheels|low handle|j hooks and safeties|fully loaded|(full )?chrome|model|flt)\b|\baka\b.*$/gi,
  /\biso (&|and) traditional\b|(?<=iso.?lateral) and traditional( option)?\b/gi,
  /\b(extra |triple |\d )?(weight|loading) horns?\b/gi,
  /\bdemo\b|\babs (& more|pressing & more)\b|\bextra$/gi,
  /\badjustable\b(?!.*(bench|pulley|cable|hyper|decline|crossover))/gi,
  /\b(extremely|super|very) rare\b|\brare( model)?\b|\b(fully )?refurbished\b|\bremanufactured\b|\blike new\b|\bbrand new\b|\bimmaculate\b|\bstellar\b|\bvintage\b/gi,
  /\boriginal (oem|factory)\b|\boem\b|\boriginal\b|\bog\b|\b(gen (1|ii)|(1st|first) gen(eration)?)\b|\bcirca \d{4}\b|\bold school\b/gi,
  /\b(newest|latest|current|new|newer) (model|style|series)\b|\btitanium\b|\bplatinum\b|\bfull chrome\b|\bcompact version\b|\bheavy duty\b/gi,
  /\b(center (& )?)?(center|chain|belt) driven\b|\blinear\b|\bcounter ?balanced\b|\bangled(?= linear| leg)|\bfully\b/gi,
  /\bmulti grip\b|\b(bi[- ]?lateral|biangular|converging|diverging|dual axis)\b|\bleverage(?! squat)\b/gi,
  /\bselectorized\b|\bcommercial\b|\bplate loaded\b|\bplate laoded\b|\bbody ?weight\b(?= ?&| dip)/gi,
  /-?\s*\b(inner ?(&|\/|and)? ?)?outer thigh( 2 in 1)?\b/gi,
  /(?<=\bdip) (& )?(triceps & chest|chest (&|and) tri(s|ceps?)|chest)( press)?\b/gi,
  /\babs obliques?.*$/i,
];

/** One wording per movement, matching the names already in the catalogue */
const WORDING: [RegExp, string][] = [
  [/\biso ?-?lateral\b/gi, "ISO-Lateral"],
  [/\buni-? ?lateral\b/gi, "Unilateral"],
  [/\bprone lying\b/gi, "Prone"],
  [/\b(leg sled )?(super )?horizontal lying leg press\b|\blying horizontal leg press\b/gi, "Horizontal Leg Press"],
  [/\bleg sled seated( \d+)? leg press\b/gi, "Seated Leg Press"],
  [/\bseated leg squat press\b|\bseated leg press squat press\b/gi, "Seated Leg Press"],
  [/\boverhea(r)?d shoulder press(es)?\b|\bshoulder presses\b|\bohp shoulder press\b/gi, "Overhead Press"],
  [/\b(ab|abdominal) crunch\b/gi, "Abdominal Crunch"],
  [/\bhack ?squat hack ?squat\b|\bhacksquat\b/gi, "Hack Squat"],
  [/\b(chest )?(pectoral|pec) fly\b/gi, "Pec Fly"],
  [/\bpec fly (&|and|\/)? ?rear delt( combo)?\b/gi, "Pec Fly / Rear Delt"],
  [/\browing row\b|\brow rowing\b/gi, "Row"],
  [/\b(low cable )?row (&|and) rear delt( combo)?\b/gi, "Row / Rear Delt"],
  [/\b(ab|ad)ductor ?(&|and|\/|\/ )? ?(ab|ad)ductor( combo)?\b/gi, "Hip Abduction / Adduction"],
  [/\babductor glutes?\b|\babductor\b/gi, "Hip Abduction"],
  [/\badductor\b/gi, "Hip Adduction"],
  [/\bglute kick ?back\b/gi, "Glute Kickback"],
  [/\barm (curl )?biceps?( curl)?\b/gi, "Biceps Curl"],
  [/\bFT 360\b/gi, "FT360"],
  [/^abdominal$/gi, "Abdominal Crunch"],
  [/\bbisolator.*$/gi, "Bisolator Biceps Curl"],
  [/^unilateral lat$/gi, "Unilateral Kneeling Row"],
  [/\bsuper benches 0-90 degree( adjustable)?\b/gi, "0-90 Degree Adjustable Super Bench"],
  [/\bolympic (flat |decline |incline )?bench press\b/gi, "Olympic $1Bench"],
  [/\bjungle gym multi( station)?\b/gi, "Jungle Gym"],
  [/\bhyper ?extension\b/gi, "Hyperextension"],
  [/\b(assisted|standing assisted)( & (free[- ]weight|traditional|standing))?( &)? (dip (&|and) pull-?up|dip\/chin)( combo)?( dip)?\b/gi, "Assisted Dip / Pull-Up"],
  [/\b(fts )?dual adjustable pulley(?: dual pulley)?(?: functional trainer)?(?: cable crossover)?\b/gi, "Dual Adjustable Pulley"],
  [/\bghd ghr glute ham raise( ?(&|\/) ?developer)?\b/gi, "Glute Ham Developer"],
  [/\bt[- ]? ?bar (lever )?row\b|\btbar row\b/gi, "T-Bar Row"],
  [/\bdeadlift (squat )?(lunge|shrug) .*\bcombo\b|\bshrug deadlift .*combo\b/gi, "Deadlift / Shrug / Lunge"],
  [/\bvkr\b.*$/gi, "VKR Dip / Leg Raise"],
  [/\bpreacher scott curl\b|\bpreacher curl utility\b/gi, "Preacher Curl"],
  [/\bbicep\b(?!s)/gi, "Biceps"],
  [/\btricep\b(?!s)/gi, "Triceps"],
  [/\bdonkey calf raise\b/gi, "Donkey Calf"],
  [/\bseated calf raise\b/gi, "Seated Calf"],
  [/\bstanding calf raise\b/gi, "Standing Calf"],
  [/\btorso arm pulldown combo\b/gi, "Torso Arm Pulldown"],
  [/\bchess press\b/gi, "Chest Press"],
  [/\b3-station$/gi, "3-Station Multi Gym"],
  [/\bcombo 2 in 1 space saver\b/gi, ""],
  [/^overhead triceps$/gi, "Overhead Triceps Extension"],
  [/^multi press .*/gi, "Multi Press Flat / Incline / Shoulder"],
  [/^total chest\b.*/gi, "Total Chest Flat / Incline / Decline"],
  [/\bglute-?inator glute kickback\b/gi, "Glute-Inator Kickback"],
];

/** Brands sold in both weight-stack and plate-loaded versions of the same machine */
const PLATE_LINES = new Set(["cybex", "flex-fitness", "nebula", "strive", "paramount", "king-fitness"]);

/** Model codes, moved from wherever the dealer put them to the end of the name */
const CODES: Record<string, RegExp> = {
  bodymasters: /\(?\b(?:model )?(CX|CM|MD|LE|LXP|PS|S|B|CW)?[- ]?(\d{3})(?!-)( ?[AB])?\b\)?/i,
  icarian: /\b(FLT|FT|CW)?[- ]?(\d{3})\b/i,
  "flex-fitness": /\b(FR?)[- ]?(\d{3})\b/i,
  strive: /\b(S)-(\d{3})\b/i,
  paramount: /\b(FL|FS|FT|PFT)[- ]?(\d{2,3})\b/i,
  "king-fitness": /\b(PLD)[- ]?(\d{4})\b/i,
};

export type Listing = { title: string; url: string; image?: string; amount?: number; credit: string };

/** The rules classify() uses miss dealers' slang and Flex's own model names */
const MOVEMENTS: [RegExp, Movement][] = [
  [/functional trainer/i, "multi"],
  [/duo squat/i, "leg-press"],
  [/hip & back/i, "hip-thrust"],
  [/hamtractor|hamflexor/i, "leg-curl"],
  [/bisolator|spider curl/i, "biceps"],
  [/torso arm/i, "pulldown"],
  [/arm cross/i, "chest-fly"],
  [/dorsiflexor row|unilateral lat|incline pull/i, "row"],
  [/vkr|leg raise|parallel dip bars|abench/i, "core"],
  [/french curl|flat top triceps/i, "triceps"],
  [/power squat/i, "squat"],
  [/hip press/i, "hip-thrust"],
  [/functional training system|3-station/i, "multi"],
  [/rotary incline chest/i, "incline-press"],
  [/rotary chest|total chest|multi press|iso-lateral chest & incline|horizontal flat & incline/i, "chest-press"],
  [/rotary (upper back )?row/i, "row"],
  [/abdominal strength/i, "core"],
];
export const vintageMovement = (name: string): Movement | undefined => MOVEMENTS.find(([re]) => re.test(name))?.[1];

export function vintageLoading(name: string, title: string): Loading {
  if (/bench(?! press)|abench|olympic|rack|smith|hyperextension|roman chair|vkr|leg raise|dip bars|glute ham|(?<!biceps )preacher curl|spider curl|skull crusher|sissy/i.test(name)) return "bench-rack";
  if (/plate la?oa?ded|\bpld\b|xpload|power plus|avenger|flite|leverage/i.test(title) && !/plate loaded option/i.test(title)) return "plate";
  if (/\bstacks?\b/i.test(title) && !/jungle|crossover|station|pulley|functional/i.test(name)) return "selectorized";
  if (/\d\d degree.*(leg press|donkey)|vertical leg press|hack squat|t-bar|power squat|super squat|squat press|seated calf|shrug|lunge|belt squat|pendulum/i.test(name)) return "plate";
  if (/pulley|crossover|functional train(er|ing)|jungle gym|station|cable column|cable row/i.test(name)) return "cable";
  return "selectorized";
}

/** "Bodymasters MD 310A Chest Press w/300 lb. Stack – Super Clean" → Bodymasters, MD, "Chest Press 310A" */
export function parseVintage(raw: string): { brandSlug: string; name: string; series?: string; movement?: Movement; loading: Loading; model?: string } | null {
  const title = tidyName(raw.replace(/&#8211;|&#8212;|[–—]/g, " - ").replace(/&#38;/g, "&").replace(/[\s\u00a0]+/g, " "));
  const brandSlug = vintageBrand(title);
  if (!brandSlug || NOT_ONE_MACHINE.test(title)) return null;
  const line = LINES[brandSlug]?.find(([re]) => re.test(title));

  // The first part names the machine; the rest is sales talk
  const parts = title.replace(/^(.*?)\bfree-weight\b/i, "$1free weight").split(/\s*\|\s*|\s+-\s*|-\s+/);
  const lead = /^(original|star trac|nautilus|flite)?\s*$/i.test(parts[0]) ? 1 : 0;
  let name = parts[lead] ?? title;
  // Weights go first, so a 300 lb stack isn't mistaken for a model number
  const plain = (s: string) => WEIGHTS.reduce((n, re) => n.replace(re, " "), s);
  name = plain(name).replace(/\((horizontal)\)/i, "$1");
  // "Body Masters Decline Bench - B-105": the code sits in a later part
  const code = CODES[brandSlug] && (name.match(CODES[brandSlug]) ?? plain(parts.slice(lead + 1).join(" ")).match(CODES[brandSlug]));
  if (code) name = name.replace(code[0], " ");
  // "PS 300A Squat & PS 100 Bench Press": two machines in one listing
  if (code && CODES[brandSlug].test(name)) return null;

  name = name
    .replace(/\b(precor|icarian|cybex|nautilus|star ?trac|flex fitness|body ?masters?|med ?x|nebula|universal|total body|equipment|strive|smart strength(?: technology)?|paramount|king(?: fitness)?)\b/gi, " ")
    .replace(/\([^)]*\)/g, " ");
  if (brandSlug === "flex-fitness") name = name.replace(/\b(impact|version)\b/gi, " ");
  if (brandSlug === "bodymasters") name = name.replace(/\bpower systems\b|\b(cx|md|cm)\b|\bcircuit\b/gi, " ");
  if (brandSlug === "strive") name = name.replace(/\bprime\b/gi, " ");
  // "Rotary" is part of these machines' names as well as their line's
  if (brandSlug === "paramount") name = name.replace(/\badvanced rotary technology\b|\bart\b/gi, " ");
  else if (line) name = name.replace(line[0], " ");
  if (brandSlug === "cybex") name = name.replace(/\bclass(ic)?\b/gi, " ");
  for (const re of TALK) name = name.replace(/\s+/g, " ").replace(re, " ");
  name = name.replace(/(?<!smith )\bmachines?\b/gi, " ").replace(/\s+/g, " ").trim();
  for (const [re, to] of WORDING) name = name.replace(re, to);
  name = name
    .replace(/\bsmith$/i, "Smith Machine")
    .replace(/\b(combo|station)\s*$/i, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s&/,.-]+|[\s&/,.!-]+$/g, "");
  if (name.length < 3) return null;

  const movement = vintageMovement(name);
  if (!movement && !classify(name)) return null;
  const prefix = code?.[1]?.toUpperCase();
  // The line already says "CX"; other prefixes ("LE 408") are part of the model name
  const model = code && `${prefix && !["CX", "MD", "FLT"].includes(prefix) ? `${prefix} ` : ""}${code[2]}${(code[3] ?? "").trim().toUpperCase()}`;
  const loading = vintageLoading(name, title);
  // Dealers rarely say "plate loaded" the same way twice, so name the line from how the machine loads
  const series = line?.[1] ?? (loading === "plate" && PLATE_LINES.has(brandSlug) ? "Plate Loaded" : undefined);
  return { brandSlug, name: tidyName(model ? `${name} ${model}` : name), series, movement, loading, model: code?.[2] };
}

/** One machine per brand, line and name: prefer a listing with a price, then the most recent one */
export function mergeListings(listings: Listing[]): Raw[] {
  const best = new Map<string, Raw>();
  for (const l of listings) {
    const parsed = parseVintage(l.title);
    if (!parsed || !l.image) continue;
    const { model, ...m } = parsed;
    const raw: Raw = {
      ...m,
      url: l.url,
      image: l.image,
      credit: l.credit,
      discontinued: true,
      price: l.amount && l.amount >= 300 ? { amount: l.amount, currency: "USD", taxIncluded: 0, condition: "used" } : undefined,
    };
    // A model number settles it, however the dealer words the rest
    const key = model ? `${m.brandSlug}|${m.series}|${model}|${m.movement ?? classify(m.name)}` : machineKey(raw);
    const prev = best.get(key);
    if (!prev || (!prev.price && raw.price)) best.set(key, raw);
  }
  // The same machine often turns up again without its number
  const merged = new Map<string, Raw>();
  for (const raw of best.values()) {
    const key = machineKey(raw);
    const prev = merged.get(key);
    if (!prev) merged.set(key, raw);
    else {
      const name = [prev.name, raw.name].find((n) => /\d{3}/.test(n)) ?? prev.name;
      merged.set(key, { ...(!prev.price && raw.price ? raw : prev), name });
    }
  }
  return [...merged.values()];
}

const VINTAGE = ["flex-fitness", "cybex", "medx", "icarian", "bodymasters", "nebula", "universal", "nautilus", "strive", "paramount", "king-fitness"];

const equipmentEmpire: Source = {
  id: "fitness-equipment-empire",
  brands: VINTAGE,
  run: async () => {
    const products = await wooAll("https://www.fitnessequipmentempire.com", undefined, 40);
    const listings = products.map((p) => ({
      title: p.name,
      url: p.permalink,
      image: p.images[0]?.src,
      // Sold machines are listed at $0
      amount: p.prices && Number(p.prices.price) / 10 ** p.prices.currency_minor_unit,
      credit: "Fitness Equipment Empire (used listing)",
    }));
    // Current Nautilus lines are in the catalogue already; only its old ones belong here
    return mergeListings(listings).filter((r) => r.brandSlug !== "nautilus" || (r.series && !/\b(impact|instinct|inspiration|freedom)\b/i.test(r.name)));
  },
};

/** Titles corrected from the photos: FS-51 has a weight stack, and the other two are machines the first dealer also sells */
const CFF_TITLES: [RegExp, string][] = [
  [/^paramount leg press fs-51\b.*/i, "Paramount Leg Press FS-51"],
  [/^paramount multi-press fs-54\b.*/i, "Paramount Multi Press Flat Incline Shoulder"],
  [/^strive selectorized leg press\b.*s-108\b.*/i, "Strive Seated Leg Press"],
];

const cff: Source = {
  id: "cff-strength",
  brands: ["bodymasters", "flex-fitness", "strive", "paramount", "king-fitness"],
  run: async () => {
    const store = "https://cffstrengthequipment.com";
    const listings = (await shopifyAll(store))
      .filter((p) => /^(body ?masters|star trac flex|strive|paramount|king fitness)\b/i.test(p.title) && p.images.length)
      .map((p) => ({
        title: CFF_TITLES.reduce((t, [re, to]) => t.replace(re, to), p.title.replace(/^star trac flex\b/i, "Flex Fitness")),
        url: `${store}/products/${p.handle}`,
        image: p.images[0].src,
        amount: Number(p.variants?.[0]?.price),
        credit: "CFF Strength Equipment (used listing)",
      }));
    return mergeListings(listings);
  },
};

type WpPost = { title: { rendered: string }; link: string; _embedded?: { "wp:featuredmedia"?: { source_url?: string }[] } };

const fitnessDynamics: Source = {
  id: "fitness-dynamics-medx",
  brands: ["medx"],
  run: async () => {
    const posts = await fetchJson<WpPost[]>("https://usedmedx.com/wp-json/wp/v2/equipment?per_page=100&_embed=wp:featuredmedia");
    return mergeListings(
      posts
        // The same site sells the newer MedX by Dynex; only the pre-owned originals are vintage
        .filter((p) => p.link.includes("/pre-owned-med-x/"))
        .map((p) => ({
          title: p.title.rendered,
          url: p.link,
          image: p._embedded?.["wp:featuredmedia"]?.[0]?.source_url,
          credit: "Fitness Dynamics (pre-owned MedX)",
        })),
    );
  },
};

export const VINTAGE_DEALERS: Source[] = [equipmentEmpire, cff, fitnessDynamics];
