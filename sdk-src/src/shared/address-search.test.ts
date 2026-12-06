import { afterEach, describe, expect, it, vi } from "vitest";

import { pickedAddressComponents, searchAddresses, suggestionLabel } from "./address-search.js";

const components = { primary_line: "70 Washington St", city: "Brooklyn", state: "NY", zip_code: "11201" };
const suggestion = {
  mapbox_id: "a",
  line1: "70 Washington St APT 5A",
  line2: "Brooklyn, New York 11201, United States",
  confidence: "high" as const,
  unit_extrapolated: false,
  secondary_line: "APT 5A",
  components,
};

afterEach(() => vi.unstubAllGlobals());

describe("searchAddresses", () => {
  it("queries the web proxy and keeps well-formed suggestions", async () => {
    const fetchMock = vi.fn(async (_url: string) =>
      Response.json({ suggestions: [suggestion, { nope: true }] }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await searchAddresses("https://formvue.com", " 70 Wash ");
    expect(result).toEqual({ status: "ok", suggestions: [suggestion] });
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe("https://formvue.com/api/ga?q=70%20Wash");
  });

  it("keeps a suggestion but drops incomplete parts", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ suggestions: [{ ...suggestion, components: { primary_line: "70 Washington St", city: "" } }] }),
      ),
    );
    const result = await searchAddresses("https://formvue.com", "70 Wash");
    expect(result).toEqual({ status: "ok", suggestions: [{ ...suggestion, components: null }] });
  });

  it("does not search a short query", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await searchAddresses("https://formvue.com", "70")).toEqual({ status: "ok", suggestions: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers unavailable on throttling, outages and unreadable bodies", async () => {
    for (const response of [
      new Response("", { status: 429 }),
      new Response("", { status: 503 }),
      new Response("<html>", { status: 200 }),
    ]) {
      vi.stubGlobal("fetch", vi.fn(async () => response));
      expect(await searchAddresses("https://formvue.com", "70 Wash")).toEqual({ status: "unavailable" });
    }
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await searchAddresses("https://formvue.com", "70 Wash")).toEqual({ status: "unavailable" });
  });

  it("treats a refused query as nothing to suggest", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 400 })));
    expect(await searchAddresses("https://formvue.com", "70 Wash")).toEqual({ status: "ok", suggestions: [] });
  });
});

describe("pickedAddressComponents", () => {
  const fields = [
    { name: "phone", type: "phone" },
    { name: "address", type: "address" },
  ];
  const pick = { value: suggestionLabel(suggestion), components };

  it("sends the parts while the text is still the pick", () => {
    const picks = new Map([["address", pick]]);
    expect(pickedAddressComponents(fields, { address: pick.value }, picks)).toEqual(components);
  });

  it("sends nothing once the visitor typed over the pick, or never picked", () => {
    expect(
      pickedAddressComponents(fields, { address: "71 Washington St" }, new Map([["address", pick]])),
    ).toBeNull();
    expect(pickedAddressComponents(fields, { address: pick.value }, new Map())).toBeNull();
  });
});

describe("pickedAddressForCheckout", () => {
  const fields = [{ name: "address", type: "address" }];
  const components = { primary_line: "70 Washington St", city: "Brooklyn", state: "NY", zip_code: "11201" };

  it("returns the picked parts with the unit, and nothing for a typed-over address", async () => {
    const { pickedAddressForCheckout } = await import("./address-search.js");
    const picks = new Map([["address", { value: "70 Washington St APT 5A, Brooklyn", components, unit: "APT 5A" }]]);
    expect(pickedAddressForCheckout(fields, { address: "70 Washington St APT 5A, Brooklyn" }, picks)).toEqual({
      components,
      unit: "APT 5A",
    });
    expect(pickedAddressForCheckout(fields, { address: "somewhere else" }, picks)).toBeNull();
    const noUnit = new Map([["address", { value: "70 Washington St", components }]]);
    expect(pickedAddressForCheckout(fields, { address: "70 Washington St" }, noUnit)).toEqual({ components });
  });
});
