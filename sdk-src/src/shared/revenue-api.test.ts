import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchShopOffers, requestShopCheckout } from "./revenue-api.js";

const terms = {
  label: "Terms and Conditions of the Measure Together Program",
  url: "https://shop.example.com/terms-and-conditions/",
  version: "2026-11-11",
};

function offersAnswer(offers: unknown[]) {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ offers })));
  return fetchShopOffers("https://formvue.test", "f1~ABCD1234");
}

afterEach(() => vi.unstubAllGlobals());

describe("fetchShopOffers", () => {
  it("keeps the price and the terms", async () => {
    const [offer] = await offersAnswer([
      { key: "measure_together_bundle", ctaLabel: "Order", priceCents: 2000, terms },
    ]);
    expect(offer).toEqual({ key: "measure_together_bundle", ctaLabel: "Order", priceCents: 2000, terms });
  });

  it("reads the offer's shipping line, dropping a malformed one", async () => {
    const [free] = await offersAnswer([
      { key: "b", ctaLabel: "Order", shipping: { label: "Free Shipping", priceCents: 0 } },
    ]);
    expect(free).toEqual({ key: "b", ctaLabel: "Order", shipping: { label: "Free Shipping", priceCents: 0 } });
    const [paid] = await offersAnswer([{ key: "b", ctaLabel: "Order", shipping: { label: "Ground", priceCents: 950 } }]);
    expect(paid?.shipping).toEqual({ label: "Ground", priceCents: 950 });
    for (const shipping of [
      null,
      "free",
      { label: "Free Shipping" },
      { label: "", priceCents: 0 },
      { label: "Ground", priceCents: -1 },
      { label: "Ground", priceCents: 9.5 },
      { label: "Ground", priceCents: "950" },
    ]) {
      const [offer] = await offersAnswer([{ key: "b", ctaLabel: "Order", shipping }]);
      expect(offer, JSON.stringify(shipping)).toEqual({ key: "b", ctaLabel: "Order" });
    }
  });

  it("keeps linkPriceCents (a conditional offer) next to the full price", async () => {
    const [offer] = await offersAnswer([{ key: "b", ctaLabel: "Order", priceCents: 22000, linkPriceCents: 2000 }]);
    expect(offer).toEqual({ key: "b", ctaLabel: "Order", priceCents: 22000, linkPriceCents: 2000 });
    const [bad] = await offersAnswer([{ key: "b", ctaLabel: "Order", priceCents: 22000, linkPriceCents: "2000" }]);
    expect(bad).not.toHaveProperty("linkPriceCents");
  });

  it("reads an offer without price or terms as before", async () => {
    const [offer] = await offersAnswer([{ key: "sample_door", ctaLabel: "Order", pitch: "Free shipping" }]);
    expect(offer).toEqual({ key: "sample_door", ctaLabel: "Order", pitch: "Free shipping" });
  });

  it("reads the offer's name when Revenue sends one", async () => {
    const [named, blank] = await offersAnswer([
      { key: "a", label: "Sample door + color swatch", ctaLabel: "Order" },
      { key: "b", label: "  ", ctaLabel: "Order" },
    ]);
    expect(named).toEqual({ key: "a", label: "Sample door + color swatch", ctaLabel: "Order" });
    expect(blank).not.toHaveProperty("label");
  });

  it("ignores a price that is not a whole, non-negative number of cents", async () => {
    for (const priceCents of [-1, 19.5, "2000", Number.NaN]) {
      const [offer] = await offersAnswer([{ key: "k", ctaLabel: "Order", priceCents }]);
      expect(offer, String(priceCents)).toEqual({ key: "k", ctaLabel: "Order" });
    }
  });

  it("drops an offer whose terms cannot be shown or accepted", async () => {
    for (const bad of [
      { ...terms, url: "http://shop.example.com/terms" },
      { ...terms, url: "javascript:alert(1)" },
      { ...terms, version: "" },
      { label: terms.label, url: terms.url },
      "terms",
    ]) {
      expect(await offersAnswer([{ key: "k", ctaLabel: "Order", terms: bad }]), JSON.stringify(bad)).toEqual([]);
    }
  });
});

describe("fetchShopOffers: the offer's choice", () => {
  const shaker = {
    key: "shaker",
    label: "Shaker",
    imageUrl: "https://shop.example.com/shaker.jpg",
    colors: [
      {
        key: "tidal",
        label: "Tidal",
        imageUrl: "https://shop.example.com/shaker-tidal.jpg",
        swatchUrl: "https://shop.example.com/swatch-tidal.png",
      },
      { key: "pewter", label: "Pewter" },
    ],
  };
  const read = async (choice: unknown) => (await offersAnswer([{ key: "k", ctaLabel: "Order", choice }]))[0];

  it("keeps a plain choice as before", async () => {
    expect((await read({ label: "Door style", options: ["Shaker – White", "", 3] }))?.choice).toEqual({
      label: "Door style",
      options: ["Shaker – White"],
    });
  });

  it("reads a catalog choice: styles, their colours and their images", async () => {
    expect((await read({ label: "Sample door", styles: [shaker] }))?.choice).toEqual({
      label: "Sample door",
      styles: [shaker],
    });
  });

  it("drops malformed styles and colours and keeps the valid ones", async () => {
    const choice = await read({
      label: "Sample door",
      styles: [
        shaker,
        { key: "", label: "No key", colors: shaker.colors },
        { key: "nocolors", label: "No colours", colors: [] },
        { key: "badcolors", label: "Bad colours", colors: [{ key: "x" }, "white", null] },
        { key: "shaker", label: "Repeated", colors: shaker.colors },
        "slab",
        {
          key: "raised",
          label: "Raised",
          imageUrl: "http://shop.example.com/raised.jpg",
          colors: [
            { key: "white", label: "White", imageUrl: null, swatchUrl: "javascript:alert(1)" },
            { key: "white", label: "Repeated" },
            { key: "black", label: 3 },
          ],
        },
      ],
    });
    expect(choice?.choice).toEqual({
      label: "Sample door",
      styles: [shaker, { key: "raised", label: "Raised", colors: [{ key: "white", label: "White" }] }],
    });
  });

  it("caps styles at 20 and colours at 40", async () => {
    const colors = Array.from({ length: 45 }, (_, i) => ({ key: `c${i}`, label: `C${i}` }));
    const styles = Array.from({ length: 25 }, (_, i) => ({ key: `s${i}`, label: `S${i}`, colors }));
    const choice = (await read({ label: "Sample door", styles }))?.choice as { styles: { colors: unknown[] }[] };
    expect(choice.styles).toHaveLength(20);
    expect(choice.styles[0]!.colors).toHaveLength(40);
  });

  it("drops an offer whose choice cannot be shown", async () => {
    for (const bad of [
      { label: "Sample door", styles: [] },
      { label: "Sample door", styles: [{ key: "s", label: "S", colors: [] }] },
      { styles: [shaker] },
      { label: "Door style", options: [] },
    ]) {
      expect(await read(bad), JSON.stringify(bad)).toBeUndefined();
    }
  });
});

describe("requestShopCheckout", () => {
  const body = {
    offer: "k",
    contact: { email: "jane@example.com" },
    shippingAddress: { line1: "1 Main St", city: "Brooklyn", state: "NY", postalCode: "11201", country: "US" as const },
  };
  const answer = (status: number, payload: unknown) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(payload, { status })));
    return requestShopCheckout("https://formvue.test", "f1~ABCD1234", body);
  };

  it("sends a catalog pick as its keys", async () => {
    const fetch = vi.fn(async () => Response.json({ url: "https://shop.example.com/pay/1" }));
    vi.stubGlobal("fetch", fetch);
    await requestShopCheckout("https://formvue.test", "f1~ABCD1234", { ...body, choice: { style: "shaker", color: "pewter" } });
    const init = (fetch.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(JSON.parse(String(init.body)).choice).toEqual({ style: "shaker", color: "pewter" });
  });

  it("keeps the field an invalid_request names, and only a non-empty string", async () => {
    expect(await answer(400, { code: "invalid_request", field: "contact.email" })).toEqual({
      kind: "refused",
      code: "invalid_request",
      field: "contact.email",
    });
    expect(await answer(400, { code: "invalid_request", field: 3 })).toEqual({ kind: "refused", code: "invalid_request" });
    expect(await answer(400, { code: "invalid_request", field: "choice" })).toEqual({
      kind: "refused",
      code: "invalid_request",
      field: "choice",
    });
    expect(await answer(409, { code: "in_progress", retryAfterMs: 2000 })).toEqual({
      kind: "refused",
      code: "in_progress",
      retryAfterMs: 2000,
    });
  });
});
