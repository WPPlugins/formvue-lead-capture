import { afterEach, describe, expect, it, vi } from "vitest";

import {
  classifyUnitClass,
  displayUnit,
  lobAteUnitJunk,
  needsVerification,
  recordNotAttempted,
  recordUnverified,
  recordVerified,
  relaxPrimaryLine,
  verifyAddress,
  withUnit,
  type LobDeliverability,
  type LobVerificationResult,
} from "./address-verification.js";

// Record and relaxer cases ported from formvu-web (`lib/lob/__tests__/
// address-record.test.ts`, the relaxer's documented rules), so an embed
// answer is recorded exactly like a widget answer.

const NOW = "2026-08-16T12:00:00.000Z";

function makeResult(
  deliverability: LobDeliverability,
  components: Partial<LobVerificationResult["components"]> = {},
): LobVerificationResult {
  return {
    id: "us_ver_abc123",
    deliverability,
    lob_confidence_score: 100,
    components: {
      primary_number: "185",
      street_name: "BERRY",
      street_suffix: "ST",
      secondary_designator: "",
      secondary_number: "",
      city: "SAN FRANCISCO",
      state: "CA",
      zip_code: "94107",
      zip_code_plus_four: "1728",
      ...components,
    },
  };
}

const APARTMENT = { secondary_designator: "APT", secondary_number: "5A" };

afterEach(() => vi.unstubAllGlobals());

describe("classifyUnitClass", () => {
  it("treats a missing or incorrect unit as a multi-unit building", () => {
    expect(classifyUnitClass(makeResult("deliverable_missing_unit"))).toBe("multi_unit");
    expect(classifyUnitClass(makeResult("deliverable_incorrect_unit", APARTMENT))).toBe("multi_unit");
  });

  it("reads a confirmed unit off the components, a designator alone included", () => {
    expect(classifyUnitClass(makeResult("deliverable", APARTMENT))).toBe("multi_unit");
    expect(classifyUnitClass(makeResult("deliverable", { secondary_designator: "STE" }))).toBe("multi_unit");
  });

  it("treats a deliverable address with no unit as single-unit, and trusts USPS over an echoed unit", () => {
    expect(classifyUnitClass(makeResult("deliverable"))).toBe("single_unit");
    expect(classifyUnitClass(makeResult("deliverable_unnecessary_unit", APARTMENT))).toBe("single_unit");
    expect(
      classifyUnitClass(makeResult("deliverable", { secondary_designator: "  ", secondary_number: " " })),
    ).toBe("single_unit");
  });

  it("claims nothing for an undeliverable address", () => {
    expect(classifyUnitClass(makeResult("undeliverable", APARTMENT))).toBe("unknown");
  });
});

describe("records", () => {
  it("carries the unit, the verdict and the full components", () => {
    const record = recordVerified(makeResult("deliverable", APARTMENT), { now: NOW });
    expect(record).toMatchObject({
      status: "verified",
      unitClass: "multi_unit",
      deliverability: "deliverable",
      confidence: 100,
      unitDesignator: "APT",
      unitNumber: "5A",
      recordedAt: NOW,
    });
    expect(record.components?.city).toBe("SAN FRANCISCO");
    const plain = recordVerified(makeResult("deliverable"), { now: NOW });
    expect(plain.unitDesignator).toBeUndefined();
    expect(plain.unitNumber).toBeUndefined();
  });

  it("records why Lob could not answer, or was never asked", () => {
    expect(recordUnverified("lob_unavailable", { now: NOW })).toEqual({
      status: "unverified",
      unitClass: "unknown",
      reason: "lob_unavailable",
      recordedAt: NOW,
    });
    expect(recordNotAttempted("resolution_below_street", { now: NOW })).toEqual({
      status: "not_attempted",
      unitClass: "unknown",
      reason: "resolution_below_street",
      recordedAt: NOW,
    });
  });
});

describe("relaxPrimaryLine", () => {
  it("drops a house-number suffix that duplicates the next directional", () => {
    expect(relaxPrimaryLine("700e E 9th Ave")).toBe("700 E 9th Ave");
    expect(relaxPrimaryLine("700E EAST 9th Ave")).toBe("700 EAST 9th Ave");
  });

  it("dedupes repeated directionals", () => {
    expect(relaxPrimaryLine("700 E E 9th Ave")).toBe("700 E 9th Ave");
    expect(relaxPrimaryLine("700 E EAST 9th Ave")).toBe("700 E 9th Ave");
  });

  it("leaves a line no rule applies to unchanged", () => {
    expect(relaxPrimaryLine("700A 5th Ave")).toBe("700A 5th Ave");
    expect(relaxPrimaryLine("70 Washington Street")).toBe("70 Washington Street");
  });
});

describe("units", () => {
  it("adds a unit after the street line, with a designator when none was typed", () => {
    expect(displayUnit("5B")).toBe("Unit 5B");
    expect(displayUnit("Apt 5B")).toBe("Apt 5B");
    expect(withUnit("70 Washington Street, Brooklyn, New York 11201", "5B")).toBe(
      "70 Washington Street Unit 5B, Brooklyn, New York 11201",
    );
    expect(withUnit("70 Washington St APT 5B, Brooklyn 11201", "5B")).toBe("70 Washington St Unit 5B, Brooklyn 11201");
    expect(withUnit("70 Washington St, #5B, Brooklyn 11201", "5C")).toBe("70 Washington St Unit 5C, Brooklyn 11201");
    expect(withUnit("10 Main St, Ste. Genevieve, MO 63670", "2")).toBe("10 Main St Unit 2, Ste. Genevieve, MO 63670");
    expect(withUnit("70 Main Street, Miami, FL 33101", "5B")).toBe("70 Main Street Unit 5B, Miami, FL 33101");
    expect(withUnit("10 Space Rd, Brooklyn, NY 11201", "5B")).toBe("10 Space Rd Unit 5B, Brooklyn, NY 11201");
    expect(withUnit("10 Space View Rd APT PH, Austin", "5B")).toBe("10 Space View Rd Unit 5B, Austin");
    expect(withUnit("70 Main Street FL 2, Miami, FL 33101", "5B")).toBe("70 Main Street Unit 5B, Miami, FL 33101");
  });

  it("flags a unit Lob only partly honored", () => {
    expect(lobAteUnitJunk("7 a ffggg", makeResult("deliverable", { secondary_number: "7A" }))).toBe(true);
    expect(lobAteUnitJunk("Apt 7A", makeResult("deliverable", { secondary_number: "7A" }))).toBe(false);
  });

  it("verifies only for street and building", () => {
    expect(needsVerification("street")).toBe(true);
    expect(needsVerification("building")).toBe(true);
    expect(needsVerification("zip")).toBe(false);
    expect(needsVerification(undefined)).toBe(false);
  });
});

describe("verifyAddress", () => {
  const input = { primary_line: "185 Berry St", city: "San Francisco", state: "CA", zip_code: "94107" };

  it("posts to the web proxy and reads the Lob result", async () => {
    const result = makeResult("deliverable");
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ result }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await verifyAddress("https://formvue.com", { ...input, secondary_line: "Apt 5" })).toEqual(result);
    expect(fetchMock.mock.calls[0]![0]).toBe("https://formvue.com/api/av");
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]!.body))).toEqual({ ...input, secondary_line: "Apt 5" });
  });

  it("is null on any failure", async () => {
    for (const response of [
      Response.json({ result: null }),
      new Response("", { status: 503 }),
      new Response("", { status: 429 }),
      new Response("<html>", { status: 200 }),
      Response.json({ result: { deliverability: "maybe", components: {} } }),
    ]) {
      vi.stubGlobal("fetch", vi.fn(async () => response));
      expect(await verifyAddress("https://formvue.com", input)).toBeNull();
    }
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await verifyAddress("https://formvue.com", input)).toBeNull();
  });
});
