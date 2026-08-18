// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

// config.ts reads the origins Vite bakes in at build time. `vi.hoisted` runs
// before the import below is evaluated, which is when those are read.
vi.hoisted(() => {
  (globalThis as any).__FORMVUE_API_URL__ = "https://api.formvue.test";
  (globalThis as any).__FORMVUE_SHARE_URL__ = "https://formvue.test";
});

import { resolveContentConfig } from "./config.js";

/**
 * Host pages pass attribution the URL cannot carry — Meta CAPI dedup ids,
 * first-party cookie values, which embed instance converted. These have to
 * survive into the submission or the server-side CAPI event double-counts
 * every lead.
 */

const HOST_METADATA = {
  meta_event_id: "evt_abc123",
  fbp: "fb.1.1700000000000.1234567890",
  fbc: "fb.1.1700000000000.IwAR0abc",
  form_location: "hero",
};

function baseOptions(overrides: Record<string, any> = {}) {
  return { formId: "form_test", id: "emb_test", ...overrides };
}

afterEach(() => {
  window.history.replaceState({}, "", "/");
});

describe("host-supplied attribution metadata", () => {
  it("reaches the resolved config so it can be sent with the submission", () => {
    const config = resolveContentConfig(
      baseOptions({ attribution: { metadata: HOST_METADATA } }) as any,
    );

    expect(config.attribution.metadata).toMatchObject(HOST_METADATA);
  });

  it("merges with, rather than replaces, metadata picked up from the URL", () => {
    window.history.replaceState({}, "", "/?oppref=abc&landing_id=lp_1");

    const config = resolveContentConfig(
      baseOptions({ attribution: { metadata: HOST_METADATA } }) as any,
    );

    expect(config.attribution.metadata).toMatchObject({
      ...HOST_METADATA,
      oppref: "abc",
      landing_id: "lp_1",
    });
  });

  it("lets the host win on a key collision", () => {
    window.history.replaceState({}, "", "/?form_location=bottom");

    const config = resolveContentConfig(
      baseOptions({ attribution: { metadata: { form_location: "hero" } } }) as any,
    );

    // The integrator naming the key in code is the stronger statement of intent.
    expect(config.attribution.metadata.form_location).toBe("hero");
  });

  it("still applies when passQueryParams is off", () => {
    window.history.replaceState({}, "", "/?oppref=abc");

    const config = resolveContentConfig(
      baseOptions({
        attribution: { passQueryParams: false, metadata: HOST_METADATA },
      }) as any,
    );

    // passQueryParams suppresses the URL half only — it is not a switch for
    // metadata the host set deliberately.
    expect(config.attribution.metadata).toMatchObject(HOST_METADATA);
    expect(config.attribution.metadata.oppref).toBeUndefined();
  });

  it("keeps device-bound keys off the share URL but still submits them", () => {
    const config = resolveContentConfig(
      baseOptions({ attribution: { metadata: HOST_METADATA } }) as any,
    );

    // The share URL is opened on a different device when it arrives by SMS, so
    // the origin browser's own cookie must not ride along.
    expect(config.shareUrl).not.toContain("fbp");
    // ...but it still goes with the submission, where it is correct.
    expect(config.attribution.metadata.fbp).toBe(HOST_METADATA.fbp);

    // Click-bound and lead-bound keys do travel: they describe the lead, not
    // the browser, and the SMS path continues the same logical lead.
    expect(config.shareUrl).toContain("fbc=");
    expect(config.shareUrl).toContain("meta_event_id=");
    expect(config.shareUrl).toContain("form_location=");
  });

  it("leaves integrations that pass no metadata unchanged", () => {
    window.history.replaceState({}, "", "/?oppref=abc");

    const config = resolveContentConfig(baseOptions() as any);

    expect(config.attribution.metadata).toEqual({ oppref: "abc" });
  });
});
