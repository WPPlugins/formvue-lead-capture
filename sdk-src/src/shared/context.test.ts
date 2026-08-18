// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from "vitest";

import { collectPageParams } from "./context.js";

afterEach(() => {
  window.history.replaceState({}, "", "/");
  vi.resetModules();
  vi.unstubAllGlobals();
});

describe("collectPageParams", () => {
  it("preserves page metadata when no namespace is reserved", () => {
    window.history.replaceState(
      {},
      "",
      "/?callrail=legacy-value&gclid=google-click-id",
    );

    expect(collectPageParams().metadata).toEqual({
      callrail: "legacy-value",
      gclid: "google-click-id",
    });
  });

  it("filters reserved metadata namespaces without dropping other parameters", () => {
    window.history.replaceState(
      {},
      "",
      "/?callrail=legacy-value&CallRail=mixed-case&gclid=google-click-id",
    );

    expect(collectPageParams(["callrail"]).metadata).toEqual({
      gclid: "google-click-id",
    });
  });

  it("reserves CallRail metadata only when the integration is enabled", async () => {
    window.history.replaceState(
      {},
      "",
      "/?callrail=legacy-value&gclid=google-click-id",
    );
    vi.stubGlobal("__FORMVUE_API_URL__", "https://api.formvue.test");
    vi.stubGlobal("__FORMVUE_SHARE_URL__", "https://formvue.test");

    const { resolveInlineConfig } = await import("./config.js");
    const defaultConfig = resolveInlineConfig({ formId: "form-id" });
    const callRailConfig = resolveInlineConfig({
      formId: "form-id",
      attribution: { callrail: { enabled: true } },
    });

    expect(defaultConfig.attribution.metadata).toEqual({
      callrail: "legacy-value",
      gclid: "google-click-id",
    });
    expect(callRailConfig.attribution.metadata).toEqual({
      gclid: "google-click-id",
    });
    expect(callRailConfig.shareUrl).not.toContain("callrail");
  });
});
