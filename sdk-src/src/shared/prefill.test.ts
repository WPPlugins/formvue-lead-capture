// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// config.ts reads the origins Vite bakes in at build time. `vi.hoisted` runs
// before the import below is evaluated, which is when those are read.
vi.hoisted(() => {
  (globalThis as any).__FORMVUE_API_URL__ = "https://api.formvue.test";
  (globalThis as any).__FORMVUE_SHARE_URL__ = "https://formvue.test";
});

import { resolveContentConfig, resolveInlineConfig } from "./config.js";
import { trackImpression } from "./tracking.js";

/**
 * Prefill answers travel on their own channel. They must reach the form as
 * `preData`, and tracking keys in `attribution.metadata` must never become
 * answers.
 */

const PREFILL = {
  source: "Google/Search Engine",
  measure_assistance_needed: "assistance",
};

function baseOptions(overrides: Record<string, any> = {}) {
  return { formId: "form_test", id: "emb_test", ...overrides };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}"))));
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState({}, "", "/");
});

describe("prefill", () => {
  it("reaches the resolved config", () => {
    const config = resolveContentConfig(baseOptions({ prefill: PREFILL }) as any);

    expect(config.prefill).toEqual(PREFILL);
  });

  it("stays out of attribution metadata", () => {
    const config = resolveContentConfig(
      baseOptions({ prefill: PREFILL, attribution: { metadata: { form_location: "hero" } } }) as any,
    );

    expect(config.attribution.metadata).toEqual({ form_location: "hero" });
  });

  it("does not pick up page query params", () => {
    window.history.replaceState({}, "", "/?success=shiny&gclid=abc");

    const config = resolveContentConfig(baseOptions({ prefill: PREFILL }) as any);

    expect(config.prefill).toEqual(PREFILL);
    expect(config.prefill.success).toBeUndefined();
  });

  it("is added to the form URL, winning over a page param with the same key", () => {
    window.history.replaceState({}, "", "/?source=Facebook");

    const config = resolveInlineConfig({ formId: "form_test", prefill: PREFILL } as any);
    const url = new URL(config.shareUrl);

    expect(url.searchParams.get("source")).toBe("Google/Search Engine");
    expect(url.searchParams.get("measure_assistance_needed")).toBe("assistance");
  });

  it("is an empty map when not set", () => {
    const config = resolveContentConfig(baseOptions() as any);

    expect(config.prefill).toEqual({});
  });

  it("is not sent with impression events", () => {
    const config = resolveContentConfig(baseOptions({ prefill: PREFILL }) as any);

    trackImpression(
      config.embedApiUrl,
      config.formId,
      config.embed,
      config.attribution,
      document.createElement("div"),
    );

    const body = JSON.parse((fetch as any).mock.calls[0][1].body);
    expect(body.metadata.source).toBeUndefined();
    expect(body.metadata.measure_assistance_needed).toBeUndefined();
  });
});
