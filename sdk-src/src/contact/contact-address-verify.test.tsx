// @vitest-environment happy-dom

import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  (globalThis as any).__FORMVUE_API_URL__ = "https://api.formvue.test";
  (globalThis as any).__FORMVUE_SHARE_URL__ = "https://formvue.test";
});

import { ContactForm } from "./contact-form.js";
import { resolveContactConfig } from "../shared/config.js";
import type { FormEmbedConfig, FormLinkPayload } from "../shared/types.js";
import type { LobDeliverability, LobVerificationResult } from "../shared/address-verification.js";

// USPS verification on submit, end to end through the real ContactForm in
// preview mode: the widget's rules (street number, unit, one warning, outage
// passes), inline, and the `_addressVerification` record on the payload.

const components = { primary_line: "70 Washington Street", city: "Brooklyn", state: "NY", zip_code: "11201" };
const suggestion = {
  mapbox_id: "a",
  line1: "70 Washington Street",
  line2: "Brooklyn, New York 11201, United States",
  confidence: "high",
  unit_extrapolated: false,
  secondary_line: "",
  components,
};
const label = "70 Washington Street, Brooklyn, New York 11201, United States";

function lob(deliverability: LobDeliverability, overrides: Partial<LobVerificationResult["components"]> = {}): LobVerificationResult {
  return {
    id: "us_ver_1",
    deliverability,
    lob_confidence_score: 90,
    components: {
      primary_number: "70",
      street_name: "WASHINGTON",
      street_suffix: "ST",
      secondary_designator: "",
      secondary_number: "",
      city: "BROOKLYN",
      state: "NY",
      zip_code: "11201",
      zip_code_plus_four: "1234",
      ...overrides,
    },
  };
}

function config(resolution?: "state" | "zip" | "street" | "building", consent = false): FormEmbedConfig {
  return {
    id: "e1",
    name: "Embed",
    formId: "f1",
    ...(consent ? { optInConsent: "I agree to be contacted.", optInConsentRequired: true } : {}),
    ...(resolution ? { minimumAddressResolution: resolution } : {}),
    screens: [
      { id: "s1", config: { type: "question", field: { name: "phone", type: "phone", label: "Phone", width: "full", required: true } } },
      { id: "s2", config: { type: "question", field: { name: "address", type: "address", label: "Address", width: "full", required: true } } },
    ],
  } as unknown as FormEmbedConfig;
}

/** Routes /api/ga to the suggestion and /api/av to `answers` in order (the last repeats). */
function stubFetch(
  answers: Array<LobVerificationResult | null | number | "hang">,
  suggested: typeof suggestion = suggestion,
) {
  const avBodies: Array<Record<string, unknown>> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes("/api/ga")) return Response.json({ suggestions: [suggested] });
      avBodies.push(JSON.parse(String(init?.body)));
      const answer = answers[Math.min(avBodies.length - 1, answers.length - 1)];
      if (answer === "hang") return new Promise<Response>(() => {});
      if (typeof answer === "number") return new Response("", { status: answer });
      return Response.json({ result: answer });
    }),
  );
  return avBodies;
}

async function until(check: () => boolean) {
  for (let i = 0; i < 150; i++) {
    if (check()) return;
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
  throw new Error("timed out");
}
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 60)));

const roots: HTMLElement[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) render(null, root);
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function mount(
  resolution?: "state" | "zip" | "street" | "building",
  opts: { click?: boolean; consent?: boolean } = {},
) {
  const onPreviewSubmit = vi.fn<(payload: FormLinkPayload) => void>();
  const cfg = resolveContactConfig({
    formId: "f1",
    id: "e1",
    preview: true,
    _formConfig: config(resolution, opts.consent),
    onPreviewSubmit,
  });
  const root = document.createElement("div");
  document.body.appendChild(root);
  roots.push(root);
  render(<ContactForm config={cfg} containerRef={{ current: root }} />, root);
  await until(() => root.querySelector("form") !== null);
  const field = (name: string) => root.querySelector(`[data-fv-field="${name}"] input`) as HTMLInputElement;
  const type = (el: HTMLInputElement, value: string) =>
    act(() => {
      el.value = value;
      el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    });
  const extra = () => root.querySelector('[id="fv-address-extra"]') as HTMLInputElement | null;
  const submit = async () => {
    await act(() => {
      (root.querySelector("form") as HTMLFormElement).requestSubmit();
    });
    await settle();
  };
  await type(field("phone"), "(415) 555-0132");
  await type(field("address"), "70 Wash");
  await until(() => root.querySelector('[role="option"]') !== null);
  if (opts.click !== false) {
    await act(() => {
      (root.querySelector('[role="option"]') as HTMLElement).click();
    });
  }
  return { root, field, type, extra, submit, onPreviewSubmit };
}

describe("address verification on submit", () => {
  it("verifies a deliverable address and records it", async () => {
    const av = stubFetch([lob("deliverable")]);
    const { submit, onPreviewSubmit } = await mount("street");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av).toEqual([components]);
    const preData = onPreviewSubmit.mock.calls[0]![0].preData!;
    expect(preData.address).toBe(label);
    expect(preData._addressVerification).toMatchObject({
      address: { status: "verified", deliverability: "deliverable", unitClass: "single_unit" },
    });
  });

  it("verifies an address auto-selected on submit", async () => {
    const av = stubFetch([lob("deliverable")]);
    const { submit, onPreviewSubmit } = await mount("street", { click: false });
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av).toEqual([components]);
    expect(onPreviewSubmit.mock.calls[0]![0].preData).toMatchObject({
      address: label,
      _addressComponents: components,
      _addressVerification: { address: { status: "verified" } },
    });
  });

  it("asks for the unit inline on building, then verifies with it", async () => {
    const av = stubFetch([
      lob("deliverable_missing_unit"),
      lob("deliverable", { secondary_designator: "APT", secondary_number: "5B" }),
    ]);
    const { root, extra, type, submit, onPreviewSubmit } = await mount("building");
    await submit();
    expect(onPreviewSubmit).not.toHaveBeenCalled();
    expect(extra()).not.toBeNull();
    expect(root.textContent).toContain("needs an apartment, suite, or unit number");

    await submit();
    expect(root.textContent).toContain("Enter your apartment, suite, or unit number");
    expect(av).toHaveLength(1);

    await type(extra()!, "5B");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av[1]).toEqual({ ...components, secondary_line: "5B" });
    const preData = onPreviewSubmit.mock.calls[0]![0].preData!;
    expect(preData.address).toBe("70 Washington Street Unit 5B, Brooklyn, New York 11201, United States");
    expect(preData._addressComponents).toEqual(components);
    expect(preData._addressVerification).toMatchObject({
      address: { status: "verified", unitClass: "multi_unit", unitNumber: "5B" },
    });
  });

  it("does not ask for a unit below building", async () => {
    stubFetch([lob("deliverable_missing_unit")]);
    const { extra, submit, onPreviewSubmit } = await mount("street");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(extra()).toBeNull();
    expect(onPreviewSubmit.mock.calls[0]![0].preData!._addressVerification).toMatchObject({
      address: { unitClass: "multi_unit", deliverability: "deliverable_missing_unit" },
    });
  });

  it("asks for a missing street number and verifies with it", async () => {
    const av = stubFetch([lob("deliverable", { primary_number: "" }), lob("deliverable")]);
    const { root, extra, type, submit, onPreviewSubmit } = await mount("street");
    await submit();
    expect(onPreviewSubmit).not.toHaveBeenCalled();
    expect(root.textContent).toContain("Please add the street number");
    await type(extra()!, "72");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av[1]).toMatchObject({ primary_line: "72 70 Washington Street" });
    expect(onPreviewSubmit.mock.calls[0]![0].preData!.address).toBe(`72 ${label}`);
  });

  it("warns once on an address USPS cannot confirm, then lets it through", async () => {
    const av = stubFetch([lob("undeliverable")]);
    const { root, submit, onPreviewSubmit } = await mount("street");
    await submit();
    expect(onPreviewSubmit).not.toHaveBeenCalled();
    expect(root.textContent).toContain("couldn't verify this address");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    // The second submit reuses the cached answer — one billed call.
    expect(av).toHaveLength(1);
    expect(onPreviewSubmit.mock.calls[0]![0].preData!._addressVerification).toMatchObject({
      address: { status: "verified", deliverability: "undeliverable", unitClass: "unknown" },
    });
  });

  it("never holds a lead on a verification outage", async () => {
    stubFetch([503]);
    const { submit, onPreviewSubmit } = await mount("building");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(onPreviewSubmit.mock.calls[0]![0].preData!._addressVerification).toMatchObject({
      address: { status: "unverified", reason: "lob_unavailable" },
    });
  });

  it("does not call Lob below street, and records why", async () => {
    const av = stubFetch([lob("deliverable")]);
    const { submit, onPreviewSubmit } = await mount("zip");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av).toHaveLength(0);
    expect(onPreviewSubmit.mock.calls[0]![0].preData!._addressVerification).toMatchObject({
      address: { status: "not_attempted", reason: "resolution_below_street" },
    });
  });

  it("does nothing new when the platform sends no resolution", async () => {
    const av = stubFetch([lob("deliverable")]);
    const { submit, onPreviewSubmit } = await mount();
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av).toHaveLength(0);
    expect(onPreviewSubmit.mock.calls[0]![0].preData).not.toHaveProperty("_addressVerification");
  });

  it("lets a lead through when Lob is down after a unit prompt", async () => {
    stubFetch([lob("deliverable_missing_unit"), 503]);
    const { extra, type, submit, onPreviewSubmit } = await mount("building");
    await submit();
    await type(extra()!, "5B");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    const preData = onPreviewSubmit.mock.calls[0]![0].preData!;
    expect(preData.address).toBe("70 Washington Street Unit 5B, Brooklyn, New York 11201, United States");
    expect(preData._addressVerification).toMatchObject({ address: { status: "unverified", reason: "lob_unavailable" } });
  });

  it("keeps a street-number correction through a later unit prompt", async () => {
    const av = stubFetch([
      lob("deliverable", { primary_number: "" }),
      lob("deliverable_missing_unit"),
      lob("deliverable", { secondary_designator: "APT", secondary_number: "5B" }),
    ]);
    const { extra, type, submit, onPreviewSubmit } = await mount("building");
    await submit();
    await type(extra()!, "72");
    await submit();
    await type(extra()!, "5B");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av[2]).toMatchObject({ primary_line: "72 70 Washington Street", secondary_line: "5B" });
    expect(onPreviewSubmit.mock.calls[0]![0].preData!.address).toBe(
      "72 70 Washington Street Unit 5B, Brooklyn, New York 11201, United States",
    );
  });

  it("warns when Lob only partly honored a unit carried with a suggestion", async () => {
    stubFetch([lob("deliverable", { secondary_number: "7A" })], {
      ...suggestion,
      line1: "70 Washington Street 7 a ffggg",
      secondary_line: "7 a ffggg",
    });
    const { root, submit, onPreviewSubmit } = await mount("street");
    await submit();
    expect(onPreviewSubmit).not.toHaveBeenCalled();
    expect(root.textContent).toContain("couldn't verify this address");
  });

  it("warns when USPS rejects a unit carried with a suggestion", async () => {
    stubFetch([lob("deliverable_incorrect_unit")], {
      ...suggestion,
      line1: "70 Washington Street APT 99",
      secondary_line: "APT 99",
    });
    const { root, submit, onPreviewSubmit } = await mount("street");
    await submit();
    expect(onPreviewSubmit).not.toHaveBeenCalled();
    expect(root.textContent).toContain("couldn't verify this address");
  });

  it("checks a unit against the street USPS accepted after relaxing it", async () => {
    const typo = { ...components, primary_line: "70e E Washington Street" };
    const av = stubFetch(
      [
        lob("undeliverable"),
        lob("deliverable_missing_unit"),
        lob("deliverable", { secondary_designator: "APT", secondary_number: "5B" }),
      ],
      { ...suggestion, line1: "70e E Washington Street", components: typo },
    );
    const { extra, type, submit, onPreviewSubmit } = await mount("building");
    await submit();
    expect(av[1]).toMatchObject({ primary_line: "70 E Washington Street" });
    await type(extra()!, "5B");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av[2]).toMatchObject({ primary_line: "70 E Washington Street", secondary_line: "5B" });
    expect(onPreviewSubmit.mock.calls[0]![0].preData!._addressVerification).toMatchObject({
      address: { status: "verified" },
    });
  });

  it("lets a lead through when Lob is down on the relaxed retry", async () => {
    const typo = { ...components, primary_line: "70e E Washington Street" };
    const av = stubFetch([lob("undeliverable"), 503], { ...suggestion, line1: "70e E Washington Street", components: typo });
    const { submit, onPreviewSubmit } = await mount("street");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av).toHaveLength(2);
    expect(onPreviewSubmit.mock.calls[0]![0].preData!._addressVerification).toMatchObject({
      address: { status: "unverified", reason: "lob_unavailable" },
    });
  });

  it("brings the address into focus with a warning", async () => {
    stubFetch([lob("undeliverable")]);
    const { field, submit } = await mount("street");
    (document.activeElement as HTMLElement | null)?.blur();
    await submit();
    expect(document.activeElement).toBe(field("address"));
  });

  it("disables consent while the address is being verified", async () => {
    stubFetch(["hang"]);
    const { root, submit } = await mount("street", { consent: true });
    const consent = root.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(consent.disabled).toBe(false);
    await act(() => {
      consent.checked = true;
      consent.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await submit();
    expect(consent.disabled).toBe(true);
    expect(root.textContent).toContain("Checking your address");
  });

  it("does not verify a typed address against a lookup in another city", async () => {
    const av = stubFetch([lob("deliverable")], {
      ...suggestion,
      line1: "9999 Washington Street Northeast",
      line2: "Blaine, Minnesota 55434, United States",
      components: { primary_line: "9999 Washington Street Northeast", city: "Blaine", state: "MN", zip_code: "55434" },
    });
    const { field, type, submit, onPreviewSubmit } = await mount("street", { click: false });
    await type(field("address"), "9999 Washington Street, Brooklyn");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av).toHaveLength(0);
    const preData = onPreviewSubmit.mock.calls[0]![0].preData!;
    expect(preData.address).toBe("9999 Washington Street, Brooklyn");
    expect(preData).not.toHaveProperty("_addressComponents");
    expect(preData._addressVerification).toMatchObject({
      address: { status: "not_attempted", reason: "no_address_components" },
    });
  });

  it("verifies the unit the visitor typed, not a lookup's other unit", async () => {
    const av = stubFetch([lob("deliverable", { secondary_designator: "APT", secondary_number: "5B" })], {
      ...suggestion,
      line1: "70 Washington Street APT 5A",
      secondary_line: "APT 5A",
    });
    const { field, type, submit, onPreviewSubmit } = await mount("street", { click: false });
    await type(field("address"), "70 Washington St APT 5B, Brooklyn 11201");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av).toEqual([{ ...components, secondary_line: "APT 5B" }]);
    expect(onPreviewSubmit.mock.calls[0]![0].preData!.address).toBe("70 Washington St APT 5B, Brooklyn 11201");
  });

  it("replaces a typed unit with the one entered at the unit prompt", async () => {
    stubFetch([lob("deliverable_missing_unit"), lob("deliverable", { secondary_designator: "APT", secondary_number: "5C" })]);
    const { field, type, extra, submit, onPreviewSubmit } = await mount("building", { click: false });
    await type(field("address"), "70 Washington St, Brooklyn 11201");
    await submit();
    await type(extra()!, "5C");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(onPreviewSubmit.mock.calls[0]![0].preData!.address).toBe("70 Washington St Unit 5C, Brooklyn 11201");
  });

  it("does not verify a typed address against a lookup for another house number", async () => {
    const av = stubFetch([lob("deliverable")]);
    const { field, type, submit, onPreviewSubmit } = await mount("street", { click: false });
    await type(field("address"), "72 Washington Street, Brooklyn");
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(av).toHaveLength(0);
    expect(onPreviewSubmit.mock.calls[0]![0].preData!._addressVerification).toMatchObject({
      address: { status: "not_attempted", reason: "no_address_components" },
    });
  });

  it("drops a pending unit prompt when the builder lowers the resolution", async () => {
    stubFetch([lob("deliverable_missing_unit")]);
    const { root, extra, submit, onPreviewSubmit } = await mount("building");
    await submit();
    expect(extra()).not.toBeNull();
    const cfg = resolveContactConfig({
      formId: "f1",
      id: "e1",
      preview: true,
      _formConfig: config("street"),
      onPreviewSubmit,
    });
    await act(() => {
      render(<ContactForm config={cfg} containerRef={{ current: root }} />, root);
    });
    await settle();
    expect(extra()).toBeNull();
    await submit();
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    expect(onPreviewSubmit.mock.calls[0]![0].preData!._addressVerification).toMatchObject({
      address: { status: "verified", deliverability: "deliverable_missing_unit" },
    });
  });

  it("clears the checking state when the builder changes the resolution mid-check", async () => {
    stubFetch(["hang"]);
    const { root, submit, onPreviewSubmit } = await mount("street");
    await submit();
    expect(root.textContent).toMatch(/checking/i);
    const cfg = resolveContactConfig({ formId: "f1", id: "e1", preview: true, _formConfig: config("building"), onPreviewSubmit });
    await act(() => {
      render(<ContactForm config={cfg} containerRef={{ current: root }} />, root);
    });
    await settle();
    expect(root.textContent).not.toMatch(/checking/i);
  });

  it("starts over when the address is edited after a prompt", async () => {
    stubFetch([lob("deliverable_missing_unit")]);
    const { extra, type, field, submit } = await mount("building");
    await submit();
    expect(extra()).not.toBeNull();
    await type(field("address"), "71 Wash");
    expect(extra()).toBeNull();
  });
});
