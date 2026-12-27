import { describe, expect, it } from "vitest";
import { fillGaps, machineKey } from "@/scripts/discover/merge";
import { cleanDealerName, cleanEleikoName, dealerLoading, dealerMovement, eleikoKey, ldPrice, ldProduct, parseEuro, parseWellnessPoint, rogueLoading } from "@/scripts/discover/resellers";
import { getCatalogue } from "@/lib/catalogue";

const tg = (series: string, name: string) => machineKey({ brandSlug: "technogym", series, name });

describe("machineKey", () => {
  it("matches dealers' different wording for one machine", () => {
    expect(tg("Selection", "Abductor")).toBe(tg("Selection", "Hip Abduction / Outer Thigh"));
    expect(tg("Selection", "Arm Extension")).toBe(tg("Selection", "Arm Tricep Extension"));
    expect(machineKey({ brandSlug: "technogym", name: "Artis Leg Extension" })).toBe(tg("Artis", "Leg Extension"));
  });
  it("keeps different machines and lines apart", () => {
    expect(tg("Selection", "Abductor")).not.toBe(tg("Selection", "Adductor"));
    expect(tg("Selection", "Leg Press")).not.toBe(tg("Selection 900", "Leg Press"));
    expect(tg("Selection", "Seated Leg Curl")).not.toBe(tg("Selection", "Leg Curl"));
  });
});

describe("fillGaps", () => {
  const item = getCatalogue()[0];
  const price = { amount: 1500, currency: "EUR", taxIncluded: 0, condition: "used", source: "s", url: "https://s.example" } as const;
  it("adds a missing price but never replaces one", () => {
    expect(fillGaps({ ...item, listPrice: undefined }, { listPrice: price }).listPrice).toEqual(price);
    const own = { ...price, amount: 9 };
    expect(fillGaps({ ...item, listPrice: own }, { listPrice: price }).listPrice).toEqual(own);
  });
});

describe("reseller parsing", () => {
  it("reads European prices", () => {
    expect(parseEuro("€ 2.500,00")).toBe(2500);
    expect(parseEuro("€ 980,50")).toBe(980.5);
    expect(parseEuro("on request")).toBeUndefined();
  });
  it("reads a Wellness Point listing and replaces empty product links", () => {
    const html = `<div class="single-product-list"><div class="list-image"><img src="/img/1.jpg"></div>
      <h3 class="name"><a href="https://www.wellnesspoint.it/en/x/.html"> Leg Press</a></h3>
      <span class="product-price">€ 2.500,00</span></div>`;
    const [r] = parseWellnessPoint(html, "https://www.wellnesspoint.it/en/x/", { brandSlug: "technogym", series: "Selection" });
    expect(r).toMatchObject({ name: "Leg Press", url: "https://www.wellnesspoint.it/en/x/", image: "https://www.wellnesspoint.it/img/1.jpg" });
    expect(r.price).toMatchObject({ amount: 2500, currency: "EUR", condition: "used" });
  });
  it("finds products wrapped in a BuyAction", () => {
    const html = `<script type="application/ld+json">{"@type":"BuyAction","object":{"@type":"Product","name":"X"}}</script>`;
    expect(ldProduct(html)?.name).toBe("X");
  });
  it("prices a product by its finishes but not by its parts", () => {
    const group = (...prices: number[]) => ({ hasVariant: prices.map((price) => ({ offers: { price, priceCurrency: "USD" } })) });
    expect(ldPrice(group(595, 695), "USD", "new")?.amount).toBe(595);
    expect(ldPrice(group(340, 5395), "USD", "new")).toBeUndefined();
    expect(ldPrice(group(45, 60), "USD", "new")).toBeUndefined();
  });
  it("lets the name override a line's usual loading", () => {
    expect(dealerLoading("Adjustable Bench", "selectorized")).toBe("bench-rack");
    expect(dealerLoading("Row Free Weight", undefined)).toBe("plate");
    expect(dealerLoading("Chest Press", "plate")).toBe("plate");
  });
  it("files oddly named Rogue machines correctly", () => {
    expect(dealerMovement("AB-3 Adjustable Bench")).toBe("multi");
    expect(dealerMovement("Inverse Curl")).toBe("leg-curl");
    expect(rogueLoading("Iso Leg Press 35")).toBe("plate");
    expect(rogueLoading("FM-6 Functional Trainer")).toBe("cable");
    expect(rogueLoading("R-4 Power Rack")).toBe("bench-rack");
  });
  it("translates and shortens dealer names", () => {
    expect(cleanDealerName("Panca Spalle", undefined)).toBe("Shoulder Bench");
    expect(cleanDealerName("Chest Press Artis Technogym", "Artis")).toBe("Chest Press");
    expect(cleanEleikoName("Glute Builder Selec. Kne. Glute Iso. GSL363")).toBe("Glute Builder Selectorized Kneeling Glute Isolator");
  });
  it("treats Eleiko finishes and stack sizes as one machine", () => {
    const u = "https://eleiko.com/en/equipment/strengthmachines/cables/";
    expect(eleikoKey(`${u}3000-ms-120-05-eleiko-low-row-multi-station-120-kg-light-ivory`)).toBe(
      eleikoKey(`${u}3001-eleiko-low-row-multi-station-150-kg-vermilion`),
    );
  });
});
