import { describe, expect, it } from "vitest";

import { autoSelectSuggestion, findFullyTypedMatch, matchesTypedStreet, typedAnchorsAgree, typedStreetAgrees, typedUnitIds, typedUnitText, unitsAgree } from "./address-match.js";
import type { AddressSuggestion } from "./address-search.js";

// Ported 1:1 from formvu-web `find-fully-typed-match.test.ts`, so the embed
// and the widget settle typed text on the same address.

function suggestion(overrides: {
  primary_line: string;
  city: string;
  zip_code: string;
  mapbox_id?: string;
  line1?: string;
}): AddressSuggestion {
  return {
    mapbox_id: overrides.mapbox_id ?? "id-1",
    line1: overrides.line1 ?? overrides.primary_line,
    line2: `${overrides.city}, WA ${overrides.zip_code}`,
    confidence: "high",
    unit_extrapolated: false,
    secondary_line: "",
    components: {
      primary_line: overrides.primary_line,
      city: overrides.city,
      state: "WA",
      zip_code: overrides.zip_code,
    },
  };
}

const seabrook = suggestion({ primary_line: "3013 W Seabrook Ct", city: "Pasco", zip_code: "99301" });

describe("findFullyTypedMatch", () => {
  it("matches a fully typed address with ZIP among multiple results", () => {
    const other = suggestion({ primary_line: "3013 W Seabrook Ct", city: "Kennewick", zip_code: "99336", mapbox_id: "id-2" });
    expect(findFullyTypedMatch("3013 W Seabrook Ct,Pasco, WA 99301", [other, seabrook])).toBe(seabrook);
  });

  it("matches on city when no ZIP is typed", () => {
    expect(findFullyTypedMatch("3013 W Seabrook Ct, Pasco", [seabrook])).toBe(seabrook);
  });

  it("rejects a street-only prefix (no city or ZIP typed)", () => {
    expect(findFullyTypedMatch("3013 W Seabrook Ct", [seabrook])).toBeNull();
  });

  it("rejects a different street number", () => {
    expect(findFullyTypedMatch("3014 W Seabrook Ct, Pasco, WA 99301", [seabrook])).toBeNull();
  });

  it("rejects a mismatched ZIP", () => {
    expect(findFullyTypedMatch("3013 W Seabrook Ct, Pasco, WA 99302", [seabrook])).toBeNull();
  });

  it("rejects when street words are missing from the typed text", () => {
    expect(findFullyTypedMatch("3013 Seabrook, Pasco, WA 99301", [seabrook])).toBeNull();
  });

  it("rejects when the typed text has no street number", () => {
    expect(findFullyTypedMatch("W Seabrook Ct, Pasco, WA 99301", [seabrook])).toBeNull();
  });

  it("returns null when two results both match (ambiguous)", () => {
    const twin = { ...seabrook, mapbox_id: "id-3" };
    expect(findFullyTypedMatch("3013 W Seabrook Ct, Pasco, WA 99301", [seabrook, twin])).toBeNull();
  });

  it("ignores results without components", () => {
    const noComponents = { ...seabrook, mapbox_id: "id-4", components: null };
    expect(findFullyTypedMatch("3013 W Seabrook Ct, Pasco, WA 99301", [noComponents])).toBeNull();
  });

  it("handles a multi-word city", () => {
    const richland = suggestion({ primary_line: "10 Main St", city: "West Richland", zip_code: "99353" });
    expect(findFullyTypedMatch("10 Main St, West Richland", [richland])).toBe(richland);
    expect(findFullyTypedMatch("10 Main St, Richland", [richland])).toBeNull();
  });

  it("is punctuation- and case-insensitive", () => {
    expect(findFullyTypedMatch("3013 w seabrook ct,pasco 99301", [seabrook])).toBe(seabrook);
  });
});

describe("matchesTypedStreet", () => {
  it("matches when the typed text spells out the street line", () => {
    expect(matchesTypedStreet("3013 W Seabrook Ct", seabrook)).toBe(true);
    expect(matchesTypedStreet("3013 W Seabrook Ct, Pasco, WA 99301", seabrook)).toBe(true);
  });

  it("rejects a leftover result for a different street (stale query)", () => {
    expect(matchesTypedStreet("3013 W Oakbrook Ct", seabrook)).toBe(false);
  });

  it("rejects a different or missing street number", () => {
    expect(matchesTypedStreet("3014 W Seabrook Ct", seabrook)).toBe(false);
    expect(matchesTypedStreet("W Seabrook Ct", seabrook)).toBe(false);
  });

  it("rejects a partially typed street name", () => {
    expect(matchesTypedStreet("3013 W Seab", seabrook)).toBe(false);
  });

  it("rejects a suggestion without components", () => {
    expect(matchesTypedStreet("3013 W Seabrook Ct", { ...seabrook, components: null })).toBe(false);
  });

  it("matches the abbreviated line1 form when Mapbox canonicalizes primary_line", () => {
    const canonical = suggestion({ primary_line: "3013 Seabrook Court", line1: "3013 W Seabrook Ct", city: "Pasco", zip_code: "99301" });
    expect(matchesTypedStreet("3013 W Seabrook Ct", canonical)).toBe(true);
    expect(matchesTypedStreet("3013 Seabrook Court", canonical)).toBe(true);
    expect(matchesTypedStreet("3013 W Seabrock Ct", canonical)).toBe(false);
    expect(findFullyTypedMatch("3013 W Seabrook Ct, Pasco, WA 99301", [canonical])).toBe(canonical);
  });
});

describe("autoSelectSuggestion", () => {
  it("trusts a sole suggestion with parts, like a click on it", () => {
    expect(autoSelectSuggestion("3013 Seab", [seabrook])).toBe(seabrook);
    expect(autoSelectSuggestion("3013 Seab", [{ ...seabrook, components: null }])).toBeNull();
  });

  it("with several suggestions, picks only the one the text fully spells out", () => {
    const other = suggestion({ primary_line: "3013 W Seabrook Ct", city: "Kennewick", zip_code: "99336", mapbox_id: "id-2" });
    expect(autoSelectSuggestion("3013 W Seabrook Ct", [seabrook, other])).toBeNull();
    expect(autoSelectSuggestion("3013 W Seabrook Ct, Pasco", [seabrook, other])).toBe(seabrook);
  });

  it("picks nothing for empty text or an empty list", () => {
    expect(autoSelectSuggestion("  ", [seabrook])).toBeNull();
    expect(autoSelectSuggestion("3013 W Seabrook Ct, Pasco", [])).toBeNull();
  });
});

describe("units", () => {
  const building = suggestion({ primary_line: "70 Washington St", city: "Brooklyn", zip_code: "11201", mapbox_id: "bldg" });
  const apt5a = { ...building, mapbox_id: "apt", line1: "70 Washington St APT 5A", secondary_line: "APT 5A" };
  const other = suggestion({ primary_line: "70 Water St", city: "Brooklyn", zip_code: "11201", mapbox_id: "water" });

  it("reads units the visitor typed, anywhere, but not words of the address", () => {
    expect(typedUnitIds("70 Washington St APT 5B, Brooklyn 11201", building)).toEqual(["5B"]);
    expect(typedUnitIds("70 Washington St, APT 5B, Brooklyn 11201", building)).toEqual(["5B"]);
    expect(typedUnitIds("70 Washington St #5b", building)).toEqual(["5B"]);
    expect(typedUnitIds("70 Washington St APT PH", building)).toEqual(["PH"]);
    expect(typedUnitIds("1 Main St, Miami, FL 33101", building)).toEqual([]);

    const spaceView = suggestion({ primary_line: "10 Space View Rd", city: "Austin", zip_code: "78701" });
    expect(typedUnitIds("10 Space View Rd APT 5B", spaceView)).toEqual(["5B"]);
    expect(typedUnitIds("10 Space View Rd, Austin", spaceView)).toEqual([]);

    const genevieve = suggestion({ primary_line: "10 Main St", city: "Ste. Genevieve", zip_code: "63670" });
    expect(typedUnitIds("10 Main St, Ste. Genevieve, MO 63670", genevieve)).toEqual([]);
    expect(typedUnitIds("10 Main St Ste 200, Ste. Genevieve, MO 63670", genevieve)).toEqual(["200"]);
  });

  it("never settles a typed unit on a suggestion for another unit, or for no unit", () => {
    expect(findFullyTypedMatch("70 Washington St APT 5B, Brooklyn 11201", [apt5a, other])).toBe(apt5a);
    expect(autoSelectSuggestion("70 Washington St APT 5B, Brooklyn 11201", [apt5a, other])).toBeNull();
    expect(autoSelectSuggestion("70 Washington St APT 5B", [apt5a])).toBeNull();
    expect(autoSelectSuggestion("70 Washington St, APT 5B, Brooklyn 11201", [building])).toBeNull();
    expect(autoSelectSuggestion("70 Washington St APT PH", [building])).toBeNull();
    const spaceView = suggestion({ primary_line: "10 Space View Rd", city: "Austin", zip_code: "78701" });
    expect(autoSelectSuggestion("10 Space View Rd APT 5B", [spaceView])).toBeNull();
  });

  it("keeps alphabetic units apart", () => {
    const aptAA = { ...building, mapbox_id: "aa", line1: "70 Washington St APT AA", secondary_line: "APT AA" };
    expect(autoSelectSuggestion("70 Washington St APT BB", [aptAA])).toBeNull();
    expect(autoSelectSuggestion("70 Washington St APT AA", [aptAA])).toBe(aptAA);
  });

  it("settles on the matching unit, on street words, and never adds a unit the visitor did not type", () => {
    expect(autoSelectSuggestion("70 Washington St Apt 5A, Brooklyn 11201", [apt5a, other])).toBe(apt5a);
    expect(autoSelectSuggestion("70 Washington St #5A, Brooklyn 11201", [apt5a, other])).toBe(apt5a);
    expect(autoSelectSuggestion("70 Washington St, Brooklyn 11201", [apt5a])).toBeNull();
    const spaceView = suggestion({ primary_line: "10 Space View Rd", city: "Austin", zip_code: "78701" });
    expect(autoSelectSuggestion("10 Space View Rd, Austin", [spaceView])).toBe(spaceView);
    const genevieve = suggestion({ primary_line: "10 Main St", city: "Ste. Genevieve", zip_code: "63670" });
    expect(autoSelectSuggestion("10 Main St, Ste. Genevieve, MO 63670", [genevieve])).toBe(genevieve);
  });
});

describe("typedAnchorsAgree", () => {
  const blaine = suggestion({ primary_line: "9999 Washington St NE", city: "Blaine", zip_code: "55434" });

  it("rejects a lone result in another city or ZIP than the one typed", () => {
    expect(typedAnchorsAgree("9999 Washington Street, Brooklyn", blaine)).toBe(false);
    expect(typedAnchorsAgree("9999 Washington St 11201", blaine)).toBe(false);
    expect(autoSelectSuggestion("9999 Washington Street, Brooklyn", [blaine])).toBeNull();
  });

  it("accepts a typed city found in the city, state or locality line, skipping a unit part", () => {
    expect(typedAnchorsAgree("9999 Washington St, Blaine", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, WA", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Apt 5, Blaine", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Apt 5, Brooklyn", blaine)).toBe(false);
    expect(autoSelectSuggestion("9999 Washington St NE, Blaine", [blaine])).toBe(blaine);
  });

  it("reads every unit form as a unit, not a city, and a unit number as no ZIP", () => {
    expect(typedAnchorsAgree("9999 Washington St, # 5A, Blaine", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Lot 12, Blaine", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Spc 3", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Lot 12 Brooklyn", blaine)).toBe(false);
    expect(typedAnchorsAgree("9999 Washington St, Lot 12 Blaine", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Apt Rear, Blaine", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Apt 12345 Blaine", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Apt 12345 Brooklyn", blaine)).toBe(false);
    // A spaced letter may be a city's initial: the safe reading keeps it in the city.
    expect(typedAnchorsAgree("9999 Washington St, Apt 5 A Blaine", blaine)).toBe(false);
    const lasVegas = suggestion({ primary_line: "10 Main St", city: "Las Vegas", zip_code: "89101" });
    expect(typedAnchorsAgree("10 Main St, Apt 5 N Las Vegas", lasVegas)).toBe(false);
    expect(typedAnchorsAgree("9999 Washington St, 55434, United States,", blaine)).toBe(true);
    const brooklyn = suggestion({ primary_line: "70 Washington Street", city: "Brooklyn", zip_code: "11201" });
    const apt12345 = { ...brooklyn, line1: "70 Washington Street APT 12345", secondary_line: "APT 12345" };
    expect(autoSelectSuggestion("70 Washington St, APT 12345 Brooklyn", [apt12345])).toBe(apt12345);
    const apt5a = { ...blaine, line1: "9999 Washington St NE APT 5A", secondary_line: "APT 5A" };
    expect(typedAnchorsAgree("9999 Washington St, APT 5A Blaine 55434-1234", apt5a)).toBe(true);
    const ofallon = suggestion({ primary_line: "10 Main St", city: "O'Fallon", zip_code: "63366" });
    expect(typedAnchorsAgree("10 Main St, Unit 5 O'Fallon", ofallon)).toBe(true);
    expect(typedAnchorsAgree("10 Main St, Unit 5 O Fallon", ofallon)).toBe(true);
    const ofallonApt5 = { ...ofallon, line1: "10 Main St APT 5", secondary_line: "APT 5" };
    expect(typedAnchorsAgree("10 Main St, Bldg 2 Apt 5 O'Fallon", ofallonApt5)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Canada, MN", blaine)).toBe(false);
    const apt5b = { ...blaine, line1: "9999 Washington St NE APT 5", secondary_line: "APT 5" };
    expect(typedAnchorsAgree("9999 Washington St, Bldg 2 Apt 5, Blaine", apt5b)).toBe(true);
    const apt5 = { ...blaine, line1: "9999 Washington St NE APT 5", secondary_line: "APT 5" };
    expect(typedAnchorsAgree("9999 Washington St, Apt 5 Blaine 55434-1234", apt5)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Blaine 55434-1234", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, 55434, United States", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Blaine, MN 55434, USA", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Brooklyn, United States", blaine)).toBe(false);
    expect(typedAnchorsAgree("9999 Washington St, Apt #5, Blaine", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Apt 5 A, Blaine", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Apt 5 A Brooklyn", blaine)).toBe(false);
    const spaced = { ...blaine, line1: "9999 Washington St NE APT 5 A", secondary_line: "APT 5 A" };
    expect(typedAnchorsAgree("9999 Washington St, APT 5 A, Blaine", spaced)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, Apt Rear, Brooklyn", blaine)).toBe(false);
    expect(typedAnchorsAgree("9999 Washington St, APT #5A, Blaine", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, APT #5A Brooklyn", blaine)).toBe(false);
    const north = { ...blaine, line1: "9999 Washington St NE APT NORTH", secondary_line: "APT NORTH" };
    expect(typedAnchorsAgree("9999 Washington St, APT NORTH, Blaine", north)).toBe(true);
    const penthouse = { ...blaine, line1: "9999 Washington St NE APT PENTHOUSE", secondary_line: "APT PENTHOUSE" };
    expect(typedAnchorsAgree("9999 Washington St, APT PENTHOUSE, Blaine 55434", penthouse)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St, APT PENTHOUSE, Brooklyn", penthouse)).toBe(false);
    expect(typedAnchorsAgree("9999 Washington St APT 5A Brooklyn", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St APT 12345", blaine)).toBe(true);
    expect(typedAnchorsAgree("9999 Washington St APT 12345, Blaine 11201", blaine)).toBe(false);
  });

  it("checks the city even when the typed ZIP matches, and compares whole names", () => {
    expect(typedAnchorsAgree("9999 Washington Street, Brooklyn, 55434", blaine)).toBe(false);
    expect(typedAnchorsAgree("9999 Washington Street, Blaine, 55434", blaine)).toBe(true);
    const westRichland = suggestion({ primary_line: "10 Main St", city: "West Richland", zip_code: "99353" });
    expect(typedAnchorsAgree("10 Main St, Richland", westRichland)).toBe(false);
    expect(typedAnchorsAgree("10 Main St, West Richland WA 99353", westRichland)).toBe(true);
  });

  it("never contradicts text with no city or ZIP", () => {
    expect(typedAnchorsAgree("9999 Wash", blaine)).toBe(true);
    expect(autoSelectSuggestion("9999 Wash", [blaine])).toBe(blaine);
  });
});

describe("typedStreetAgrees", () => {
  const washington = suggestion({ primary_line: "70 Washington Street", city: "Brooklyn", zip_code: "11201" });

  it("accepts the same house number and street, in any form", () => {
    expect(typedStreetAgrees("70 Washington St, Brooklyn", washington)).toBe(true);
    expect(typedStreetAgrees("70 Washington", washington)).toBe(true);
    expect(typedStreetAgrees("70 W Washington Street APT 5B", washington)).toBe(true);
  });

  it("rejects another house number or street", () => {
    expect(typedStreetAgrees("72 Washington St, Brooklyn", washington)).toBe(false);
    expect(typedStreetAgrees("70 Lincoln St, Brooklyn", washington)).toBe(false);
    expect(typedStreetAgrees("Washington St, Brooklyn", washington)).toBe(false);
  });
});

describe("typedUnitText", () => {
  const washington = suggestion({ primary_line: "70 Washington Street", city: "Brooklyn", zip_code: "11201" });

  it("keeps the whole typed unit, as written", () => {
    expect(typedUnitText("70 Washington St APT 5 B, Brooklyn", washington)).toBe("APT 5 B");
    expect(typedUnitText("70 Washington St, #12, Brooklyn 11201", washington)).toBe("#12");
    expect(typedUnitText("70 Washington St APT 5B 11201", washington)).toBe("APT 5B");
    expect(typedUnitText("70 Washington St, Brooklyn", washington)).toBe("");
    const spaceView = suggestion({ primary_line: "10 Space View Rd", city: "Austin", zip_code: "78701" });
    expect(typedUnitText("10 Space View Rd APT 5B, Austin", spaceView)).toBe("APT 5B");
  });
});

describe("spaced unit letters", () => {
  const base = suggestion({ primary_line: "70 Washington Street", city: "Brooklyn", zip_code: "11201" });
  const apt5 = { ...base, line1: "70 Washington Street APT 5", secondary_line: "APT 5" };
  const apt5b = { ...base, line1: "70 Washington Street APT 5 B", secondary_line: "APT 5 B" };

  it("reads the whole identifier, so 5 B is never apartment 5", () => {
    expect(typedUnitIds("70 Washington St, Apartment 5 B, Brooklyn", apt5)).toEqual(["5B"]);
    expect(unitsAgree("70 Washington St, Apartment 5 B, Brooklyn", apt5)).toBe(false);
    expect(unitsAgree("70 Washington St, Apartment 5 B, Brooklyn", apt5b)).toBe(true);
    expect(autoSelectSuggestion("70 Washington Street, Apartment 5 B, Brooklyn", [apt5])).toBeNull();
    const spaceViewN = suggestion({ primary_line: "10 Space View N", city: "Austin", zip_code: "78701" });
    expect(typedUnitIds("10 Space View N, Austin", spaceViewN)).toEqual([]);
    expect(autoSelectSuggestion("10 Space View N, Austin", [spaceViewN])).toBe(spaceViewN);
  });
});
