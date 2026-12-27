import * as cheerio from "cheerio";
import type { ListPrice, Loading, Movement } from "../../lib/types";
import { fetchText } from "../scrape/http";
import { classify, tidyName } from "./classify";
import { shopifyAll, type Raw, type Source } from "./sources";

/**
 * Machines whose makers turn automated visitors away (technogym.com, panattasport.com) or publish no
 * readable catalogue (Matrix, Precor), read from resellers, refurbishers and distributors that do allow
 * it. Rogue and Eleiko are here too: their own sites are open, and Eleiko also distributes Precor.
 */

type LdProduct = {
  "@type"?: string;
  name?: string;
  image?: string | string[];
  description?: string;
  brand?: { name?: string };
  offers?: LdOffer | LdOffer[];
  object?: LdProduct;
  hasVariant?: LdProduct[];
  "@graph"?: LdProduct[];
};
type LdOffer = { price?: string | number; priceCurrency?: string; priceSpecification?: { valueAddedTaxIncluded?: boolean } };

/** The schema.org Product (or group of variants) on a page, including one inside a BuyAction or @graph */
export function ldProduct(html: string): LdProduct | null {
  const $ = cheerio.load(html);
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    try {
      const parsed = JSON.parse($(el).text()) as LdProduct | LdProduct[];
      const nodes = (Array.isArray(parsed) ? parsed : [parsed]).flatMap((n) => n["@graph"] ?? [n]);
      const products = nodes.map((n) => (n["@type"] === "BuyAction" ? n.object : n)).filter((n) => n?.name);
      const found = products.find((n) => n!["@type"] === "ProductGroup") ?? products.find((n) => n!["@type"] === "Product");
      if (found) return found;
    } catch {
      // ignore malformed blocks
    }
  }
  return null;
}

const firstImage = (p: LdProduct): string | undefined =>
  (Array.isArray(p.image) ? p.image[0] : p.image) ?? (p.hasVariant?.[0] && firstImage(p.hasVariant[0]));
const offersOf = (p: LdProduct): LdOffer[] => [p.offers ?? []].flat().concat((p.hasVariant ?? []).flatMap(offersOf));

export function ldPrice(p: LdProduct, currency: ListPrice["currency"], condition: ListPrice["condition"], taxIncluded = 0): Raw["price"] {
  const amounts = offersOf(p)
    .filter((o) => o.priceCurrency?.toUpperCase() === currency)
    .map((o) => Number(o.price))
    .filter((n) => n > 0);
  const low = Math.min(...amounts);
  // Colours and finishes cost about the same. A wide spread means the "variants" are parts of a configurable
  // product, so none of them is the machine's price: leave it out and let the site estimate it.
  if (!amounts.length || low < 300 || Math.max(...amounts) > low * 1.5) return undefined;
  return { amount: low, currency, taxIncluded, condition };
}

/** Read one page per machine, trying its alternate URLs in order until one loads */
async function eachPage(id: string, machines: string[][], read: (url: string, html: string) => Raw | null): Promise<Raw[]> {
  const out: Raw[] = [];
  let failed = 0;
  for (const urls of machines) {
    let error = "";
    for (const url of urls) {
      try {
        const raw = read(url, await fetchText(url));
        if (raw) out.push(raw);
        error = "";
        break;
      } catch (e) {
        error = (e as Error).message;
      }
    }
    if (error) {
      failed++;
      console.log(`  [${id}] ${error}`);
    }
  }
  if (machines.length && failed === machines.length) throw new Error("every page failed");
  if (failed) console.log(`  [${id}] ${failed} of ${machines.length} machines had no live page`);
  return out;
}

// ---------- Wellness Point (Italy): refurbished Technogym, Panatta and Matrix ----------

const WP_LINES: Record<string, { brandSlug: string; series?: string; loading?: Loading; discontinued?: boolean }> = {
  "artis-technogym": { brandSlug: "technogym", series: "Artis", loading: "selectorized" },
  "technogym-easy-line": { brandSlug: "technogym", series: "Easy Line" },
  "technogym-element": { brandSlug: "technogym", series: "Element", loading: "selectorized" },
  "technogym-isotonic-line": { brandSlug: "technogym", series: "Isotonic", loading: "selectorized", discontinued: true },
  "technogym-kinesis-station": { brandSlug: "technogym", series: "Kinesis", loading: "cable" },
  "technogym-kinesis": { brandSlug: "technogym", series: "Kinesis", loading: "cable" },
  "technogym-plurima": { brandSlug: "technogym", series: "Plurima" },
  "technogym-pure-strenght": { brandSlug: "technogym", series: "Pure Strength", loading: "plate" },
  "technogym-selection-med": { brandSlug: "technogym", series: "Selection Med", loading: "selectorized" },
  "technogym-selection-pro": { brandSlug: "technogym", series: "Selection Pro", loading: "selectorized" },
  "technogym-selection": { brandSlug: "technogym", series: "Selection", loading: "selectorized" },
  "panatta-sport-equipment": { brandSlug: "panatta" },
  matrix: { brandSlug: "matrix" },
};

/** Wellness Point leaves some names, or parts of them, in Italian */
const ITALIAN: [RegExp, string][] = [
  [/\bpanca iperextension\b/i, "Hyperextension Bench"],
  [/\bpanca inclinata\b/i, "Incline Bench"],
  [/\bpanca orizzontale\b/i, "Flat Bench"],
  [/\bpanca spalle\b/i, "Shoulder Bench"],
  [/\bpanca (crunch|scott|lower back)\b/i, "$1 Bench"],
  [/\bcavi incrociati\b/i, "Cable Crossover"],
  [/\bcastello tricipiti a 4\b/i, "4-Station Triceps Tower"],
  [/\bercolina doppia( linea)?\b/i, "Double Cable Column"],
  [/\bercolina\b/i, "Cable Column"],
  [/\bcarico libero\b/i, "Plate Loaded"],
  [/\s*\(calcio del mulo\)/i, " Kickback"],
  [/\borizzontale\b/i, "Horizontal"],
  [/\bseduto\b/i, "Seated"],
  [/\bprono\b/i, "Prone"],
  [/\bfreee weight\b|\bfree weigth\b/i, "Free Weight"],
  [/\bkneegling\b/i, "Kneeling"],
  [/\bstand\. position\b/i, "Standing"],
  [/\bsit\. position\b/i, "Seated"],
  [/\bscott bench\b/i, "Scott Preacher Bench"],
  [/\bh\.p\./i, ""],
  [/\blux line\b/i, ""],
];

/** Dealer names the shared classifier doesn't know, or would get wrong */
const DEALER_MOVEMENTS: [RegExp, Movement][] = [
  [/vertical traction|^lat$|lat machine|dorsy bar/i, "pulldown"],
  [/^pectoral/i, "chest-fly"],
  [/^delt'?s$/i, "lateral-raise"],
  // Rogue's "AB-3 Adjustable Bench" is a bench model, not an ab machine
  [/^ab-\d.*bench/i, "multi"],
  [/inverse curl/i, "leg-curl"],
  // Kinesis stations (One, Wall, High and Low Pull) and Radiant are adjustable-pulley trainers
  [/^radiant$|^one$|^wall$|^(high|low) pull$/i, "functional-trainer"],
  [/^cross cables$/i, "cable-crossover"],
  [/multipower/i, "multi"],
  [/multi ?hip/i, "hip-thrust"],
  [/hyper ?extension/i, "lower-back"],
  [/^ghd\b/i, "leg-curl"],
  [/vertical row/i, "row"],
  [/\bscott\b/i, "biceps"],
  [/shoulder bench/i, "shoulder-press"],
  [/chin ?(up)? ?\/? ?dip|assisted dips|combined parallel/i, "pulldown"],
];
export const dealerMovement = (name: string) => DEALER_MOVEMENTS.find(([re]) => re.test(name))?.[1];

/** What the name says about loading beats what the line usually is ("Adjustable Bench" in a weight-stack line) */
export function dealerLoading(name: string, line?: Loading): Loading | undefined {
  if (/bench|rack|multipower|smith/i.test(name)) return "bench-rack";
  if (/free weight|plate loaded/i.test(name)) return "plate";
  if (/cable|pulley|crossover/i.test(name)) return "cable";
  return line;
}

/** Storage, circuits sold as one lot, and spare parts */
const DEALER_SKIP = /circuit|holder|portadischi|handlebar rack|platform|^supports$|power runner|parallel high bar/i;

/** Drop what the dealer repeats ("Chest Press Artis Technogym") or varies by colour ("Leg Curl Med White Color") */
export function cleanDealerName(raw: string, series?: string): string {
  const drop = ["technogym", "pure strength", "pure strenght", "selection pro", "x pression", "panatta( sport)?", "matrix", "(black|white|silver|grey)( colou?r)?", "machine$", ...(series ? [series, series.replace(/^Selection /, "")] : [])];
  let n = ITALIAN.reduce((t, [re, en]) => t.replace(re, en), raw);
  for (const d of drop) n = n.replace(new RegExp(`(^|\\s)${d}(?=\\s|$)`, "gi"), " ");
  n = n.replace(/\bR\.o\.m\./i, "ROM").replace(/\s+/g, " ").trim();
  return n.length >= 3 ? n : raw;
}

/** Panatta and Matrix listings carry the line inside the name */
const NAMED_LINES = /\b(Fit Evo|Fit 2000|Sec|Monolith|Freeweight|Aura|Versa|Ultra|Magnum)\b/i;

/** "€ 2.500,00" → 2500 */
export function parseEuro(text: string): number | undefined {
  const m = text.match(/([\d.]+)(?:,(\d{2}))?/);
  const n = m ? Number(m[1].replace(/\./g, "") + (m[2] ? `.${m[2]}` : "")) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export function parseWellnessPoint(html: string, pageUrl: string, line: (typeof WP_LINES)[string]): Raw[] {
  const $ = cheerio.load(html);
  return $(".single-product-list")
    .toArray()
    .flatMap((el): Raw[] => {
      const a = $(el).find("h3.name a").first();
      const full = tidyName(a.text());
      const named = line.series ? undefined : full.match(NAMED_LINES)?.[1];
      const series = line.series ?? named?.replace(/^fit evo$/i, "Fit EVO").replace(/^sec$/i, "SEC");
      const name = cleanDealerName(full, series);
      const href = a.attr("href");
      if (!name || !href || DEALER_SKIP.test(full)) return [];
      const amount = parseEuro($(el).find(".product-price").first().text());
      const image = $(el).find(".list-image img").attr("src");
      return [
        {
          ...line,
          series,
          name: line.series === "Kinesis" || line.series === "Plurima" ? tidyName(`${line.series} ${name}`) : name,
          movement: dealerMovement(name),
          loading: dealerLoading(name, line.loading),
          // Some products have an empty page name (".../.html"); link the listing instead
          url: /\/\.html$/.test(href) ? pageUrl : new URL(href, pageUrl).href,
          image: image && !/logo|no-?image/i.test(image) ? new URL(image, pageUrl).href : undefined,
          credit: "Wellness Point (refurbished listing)",
          // The shop doesn't say whether VAT is inside the price, so none is deducted
          price: amount && amount >= 300 ? { amount, currency: "EUR", taxIncluded: 0, condition: "used" } : undefined,
        },
      ];
    });
}

const wellnessPoint: Source = {
  id: "wellness-point",
  brands: ["technogym", "panatta", "matrix"],
  run: async () => {
    const out = new Map<string, Raw>();
    let ok = 0;
    for (const [slug, line] of Object.entries(WP_LINES)) {
      const base = `https://www.wellnesspoint.it/en/refurbished/strength/${slug}`;
      for (let page = 1; page <= 10; page++) {
        const url = page === 1 ? `${base}/` : `${base}/${page}.html`;
        try {
          const html = await fetchText(url);
          ok++;
          for (const r of parseWellnessPoint(html, url, line)) out.set(`${slug}|${r.name}`, r);
          if (!html.includes(`${slug}/${page + 1}.html`)) break;
        } catch (e) {
          console.log(`  [wellness-point] ${url}: ${(e as Error).message}`);
          break;
        }
      }
    }
    if (!ok) throw new Error("every page failed");
    return [...out.values()];
  },
};

// ---------- Refurbed (Germany): refurbished Technogym ----------

const refurbed: Source = {
  id: "refurbed",
  brands: ["technogym"],
  run: async () => {
    const listing = "https://www.refurbed.de/en-de/sc/strength-machines/";
    const $ = cheerio.load(await fetchText(listing));
    const urls = new Set<string>();
    $("a[href*='/p/technogym-']").each((_, a) => {
      const u = new URL($(a).attr("href")!, listing);
      urls.add(`${u.origin}${u.pathname}`);
    });
    return eachPage("refurbed", [...urls].map((u) => [u]), (url, html) => {
      const p = ldProduct(html);
      if (!p || !/technogym/i.test(p.brand?.name ?? p.name!)) return null;
      const name = tidyName(p.name!.replace(/^technogym\s+/i, ""));
      const series = name.match(/^(Selection 900|Pure Strength|Artis|Element|Selection)\b/i)?.[1];
      const offer = offersOf(p)[0];
      return {
        brandSlug: "technogym",
        movement: dealerMovement(name),
        name: series ? name.slice(series.length).trim() || name : name,
        series,
        loading: dealerLoading(name, series === "Pure Strength" ? "plate" : series ? "selectorized" : undefined),
        url,
        image: firstImage(p),
        credit: "Refurbed (refurbished listing)",
        // German consumer prices include 19% VAT; only deduct it where the page says so
        price: ldPrice(p, "EUR", "used", offer?.priceSpecification?.valueAddedTaxIncluded ? 0.19 : 0),
      };
    });
  },
};

// ---------- Global Fitness (US): used Technogym ----------

const globalTechnogym: Source = {
  id: "global-fitness-technogym",
  brands: ["technogym"],
  run: async () => {
    const store = "https://www.globalfitness.com";
    return (await shopifyAll(store, "used-technogym-strength-equipment"))
      .filter((p) => /technogym/i.test(p.vendor) && p.images.length)
      .map((p) => {
        const name = tidyName(p.title).replace(/^technogym\s+/i, "");
        const series = name.match(/^(Selection|Kinesis|Element|Artis|Pure Strength)\b/i)?.[1];
        const amount = Number(p.variants?.[0]?.price);
        return {
          brandSlug: "technogym",
          name: series ? name.slice(series.length).trim() : name,
          series,
          movement: dealerMovement(series ? name.slice(series.length).trim() : name),
          loading: series === "Kinesis" ? ("cable" as const) : series === "Pure Strength" ? ("plate" as const) : ("selectorized" as const),
          url: `${store}/products/${p.handle}`,
          image: p.images[0].src,
          credit: "Global Fitness (dealer listing)",
          price: amount >= 300 ? { amount, currency: "USD" as const, taxIncluded: 0, condition: "used" as const } : undefined,
        };
      });
  },
};

// ---------- Eleiko: its own machines, and Precor's current lines (Eleiko is a Precor distributor) ----------

const FINISH =
  /[-\s](assembl\w*|assem|black|blackpearl|bl|charcoal|white|silver|gloss|stainless|light-ivory|vermilion|signal-yellow|fir-green|strong-blue|skai|pur)\b.*$/;

/** Expand Eleiko's shortened product titles and drop finishes and catalogue codes */
export function cleanEleikoName(raw: string): string {
  const FIXES: [RegExp, string][] = [
    [/,?\s*\b\d+ kg\b/i, ""],
    [/[\s-]+black\b.*$/i, ""],
    [/,\s*pur$/i, ""],
    [/\s+[A-Z]{1,3}\d{3,4}$/i, ""],
    [/\bselec\./i, "Selectorized"],
    [/\bkne\./i, "Kneeling"],
    [/\bpend\./i, "Pendulum"],
    [/\bmultiabduct\./i, "Multi Abductor"],
    [/\biso\./i, "Isolator"],
    [/\bextens\./i, "Extension"],
    [/\breal delt\b/i, "Rear Delt"],
    [/\bw\/\s?/i, "with "],
    [/\s*\/\s*/g, " / "],
  ];
  const n = FIXES.reduce((t, [re, to]) => t.replace(re, to), raw).replace(/[\s,-]+$/, "").trim();
  return tidyName(n);
}

/** Finish, weight-stack size and pre-assembly are options of one machine, so they share a key */
export function eleikoKey(url: string): string {
  return url
    .split("/")
    .pop()!
    .replace(/^.*?(?=(eleiko|precor)-)/, "")
    .replace(FINISH, "")
    .replace(/-\d+-kg\b/, "")
    .replace(/-[a-z]{1,3}\d{3,4}$/, "")
    .replace("shoulderpress", "shoulder-press")
    .replace("hacksquatmachine", "hack-squat-machine");
}

const eleiko: Source = {
  id: "eleiko",
  brands: ["eleiko", "precor"],
  run: async () => {
    const xml = await fetchText("https://eleiko.com/sitemap.xml");
    const pick = new Map<string, string[]>();
    const category = /^https:\/\/eleiko\.com\/en\/equipment\/(strengthmachines\/(selectorized|plateloaded|cables)|racksandrigs\/racks|benches\/(workout|competition)benches)\/[^/]+$/;
    for (const u of [...new Set([...xml.matchAll(/https:\/\/eleiko\.com\/en\/equipment\/[^"<\s]+/g)].map((m) => m[0]))].sort()) {
      const key = eleikoKey(u);
      if (!category.test(u) || !classify(key.replace(/-/g, " "))) continue;
      // The Precor range is only live in the Nordic stores, so that's where its pages are read
      const page = /-precor-/.test(u) ? u.replace("/en/", "/en-se/") : u;
      const urls = pick.get(key) ?? [];
      if (urls.length < 3) pick.set(key, [...urls, page]);
    }
    return eachPage("eleiko", [...pick.values()], (url, html) => {
      const p = ldProduct(html);
      if (!p) return null;
      const precor = /-precor-/.test(url);
      const name = cleanEleikoName(p.name!.replace(/\s+-\s+.*$/, "").replace(/^(eleiko|precor)\s+/i, ""));
      if (/connector/i.test(name)) return null;
      const series = name.match(precor ? /^(Resolute|Vitality|Discovery|Glute Builder)\b/i : /^(Prestera)\b/i)?.[1];
      return {
        brandSlug: precor ? "precor" : "eleiko",
        name: series ? name.slice(series.length).trim() : name,
        series,
        // Same category as the hand-reviewed entry for this bench, so the two are matched up
        movement: !precor && name === "Adjustable Bench" ? "incline-press" : dealerMovement(name),
        loading: /smith/i.test(name) ? "bench-rack" : url.includes("/plateloaded/") ? "plate" : url.includes("/cables/") ? "cable" : url.includes("/selectorized/") ? "selectorized" : "bench-rack",
        url,
        image: firstImage(p),
        credit: precor ? "Eleiko (Precor distributor)" : "Eleiko (official catalogue)",
        context: p.description,
      };
    });
  },
};

// ---------- Rogue ----------

const ROGUE_CATEGORIES: { path: string; movement?: Movement }[] = [
  { path: "strength-equipment/strength-training/lower-body" },
  { path: "strength-equipment/strength-training/upper-body" },
  { path: "strength-equipment/strength-training/benches" },
  { path: "strength-equipment/strength-training/ghds", movement: "leg-curl" },
  { path: "strength-equipment/strength-training/reverse-hypers", movement: "hip-thrust" },
  { path: "strength-equipment/functional-trainers" },
  { path: "rogue-rigs-racks/power-racks" },
  { path: "rogue-rigs-racks/squat-stands" },
];
/** Rogue also sells other makers' gear, spare parts and rack add-ons under the same categories */
const ROGUE_OWN = /^(rogue|monster|westside|r-\d|rm-|rml-|s-\d|sm-|sml-)/;
const ROGUE_SKIP = /add-on|package|kids|at+[ac]*t*chment|kit$|pad|wedge|hanger|prop|board|custom|slinger|landmine|seat$|parts|-box|cuff|lat-bar|adjustable-bench-2-0/;

/** Rogue's cards don't state how a machine is loaded; its strength machines take plates unless they're cable units */
export function rogueLoading(name: string): Loading {
  if (/trainer|cable|pulldown/i.test(name)) return "cable";
  if (/leg press|belt squat|leg curl|t[- ]bar|reverse hyper|scout hyper|z hyper/i.test(name)) return "plate";
  return "bench-rack";
}

const rogue: Source = {
  id: "rogue",
  brands: ["rogue"],
  run: async () => {
    const store = "https://www.roguefitness.com";
    const found = new Map<string, Movement | undefined>();
    for (const c of ROGUE_CATEGORIES) {
      try {
        const $ = cheerio.load(await fetchText(`${store}/${c.path}`));
        for (const el of $('script[type="application/ld+json"]').toArray()) {
          const ld = JSON.parse($(el).text()) as { mainEntity?: { itemListElement?: { url: string }[] } };
          for (const item of ld.mainEntity?.itemListElement ?? []) {
            const slug = new URL(item.url).pathname.slice(1);
            const movement = c.movement ?? classify(slug.replace(/-/g, " ")) ?? undefined;
            if (movement && ROGUE_OWN.test(slug) && !ROGUE_SKIP.test(slug) && !found.get(slug)) found.set(slug, c.movement);
          }
        }
      } catch (e) {
        console.log(`  [rogue] ${c.path}: ${(e as Error).message}`);
      }
    }
    if (!found.size) throw new Error("no products found");
    return eachPage("rogue", [...found.keys()].map((s) => [`${store}/${s}`]), (url, html) => {
      const p = ldProduct(html);
      if (!p) return null;
      const name = tidyName(p.name!.replace(/\brogue\s+/gi, "").replace(/\s+-\s+(mg |matte |satin )?black$/i, ""));
      const series = name.match(/^(Monster Lite|Monster|Infinity|Westside)\b/i)?.[1];
      const movement = found.get(new URL(url).pathname.slice(1)) ?? dealerMovement(name);
      return {
        brandSlug: "rogue",
        name: series ? name.slice(series.length).trim() || name : name,
        series,
        movement,
        loading: rogueLoading(name),
        url,
        image: firstImage(p),
        credit: "Rogue Fitness (official store)",
        context: p.description,
        price: ldPrice(p, "USD", "new"),
      };
    });
  },
};

export const RESELLERS: Source[] = [wellnessPoint, refurbed, globalTechnogym, eleiko, rogue];
