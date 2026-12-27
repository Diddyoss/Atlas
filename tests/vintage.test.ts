import { describe, expect, it } from "vitest";
import { classify } from "@/scripts/discover/classify";
import { machineKey } from "@/scripts/discover/merge";
import { mergeListings, parseVintage, vintageBrand } from "@/scripts/discover/vintage";
import { getCatalogue } from "@/lib/catalogue";

describe("vintage dealer titles", () => {
  it("recognises the brand", () => {
    expect(vintageBrand("Cybex VR2 Incline Chest Press")).toBe("cybex");
    expect(vintageBrand("Body Masters Selectorized Pec Deck CM260")).toBe("bodymasters");
    expect(vintageBrand("Precor Icarian Super Squat 624")).toBe("icarian");
    expect(vintageBrand("Some Unknown Leg Press")).toBeUndefined();
  });
  it("reads the machine behind the sales talk", () => {
    const m = parseVintage("Cybex VR2 Incline Chest Press - Refurbished");
    expect(m).toMatchObject({ brandSlug: "cybex", series: "VR2", name: "Incline Chest Press" });
    expect(m!.name).not.toMatch(/refurb/i);
  });
  it("doesn't take a stack weight for a model code", () => {
    expect(parseVintage("MedX Leg Extension 480 lb Stack")?.name).toBe("Leg Extension");
  });
});

describe("mergeListings", () => {
  const listing = (title: string, amount?: number) => ({ title, amount, url: `https://d.example/${encodeURIComponent(title)}/${amount}`, image: "https://d.example/a.jpg", credit: "Dealer" });
  it("keeps one machine per model, preferring the listing with a price", () => {
    const out = mergeListings([listing("Cybex VR2 Incline Chest Press"), listing("Cybex VR2 Incline Chest Press - Refurbished", 1500)]);
    expect(out).toHaveLength(1);
    expect(out[0].discontinued).toBe(true);
    expect(out[0].price).toMatchObject({ amount: 1500, currency: "USD", condition: "used" });
  });
  it("keeps plate-loaded and weight-stack versions apart", () => {
    const key = (loading: string) => machineKey({ brandSlug: "nebula", name: "Leg Extension", loading });
    expect(key("plate")).not.toBe(key("selectorized"));
  });
});

describe("movement rules", () => {
  it("files easily confused names correctly", () => {
    expect(classify("Eagle Incline Pull 11020")).toBe("row");
    expect(classify("Iso Lateral High Row")).toBe("row");
    expect(classify("Incline Triceps Pushdown")).toBe("triceps");
    expect(classify("Abdominal Curl CM 320")).toBe("core");
  });
  it("covers the vintage brands in the catalogue", () => {
    const n = (b: string) => getCatalogue().filter((i) => i.brandSlug === b).length;
    for (const b of ["flex-fitness", "bodymasters", "medx", "nebula", "icarian"]) expect(n(b)).toBeGreaterThan(10);
  });
});
