// @vitest-environment happy-dom

import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

// config.ts reads the origins Vite bakes in at build time.
vi.hoisted(() => {
  (globalThis as any).__FORMVUE_API_URL__ = "https://api.formvue.test";
  (globalThis as any).__FORMVUE_SHARE_URL__ = "https://formvue.test";
});

import { ContactForm } from "./contact-form.js";
import { resolveContactConfig } from "../shared/config.js";
import type { FormEmbedConfig, FormLinkPayload } from "../shared/types.js";

// The submit path end to end: a pick in the address field must reach the
// form-link payload as `preData._addressComponents`. Preview mode hands the
// payload to `onPreviewSubmit` instead of the network.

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
const label = "70 Washington St APT 5A, Brooklyn, New York 11201, United States";
// The same building without a unit — what auto-selection may settle "70 Wash" on.
const building = { ...suggestion, mapbox_id: "bldg", line1: "70 Washington St", secondary_line: "" };
const buildingLabel = "70 Washington St, Brooklyn, New York 11201, United States";

const formConfig = {
  id: "e1",
  name: "Embed",
  formId: "f1",
  screens: [
    { id: "s1", config: { type: "question", field: { name: "phone", type: "phone", label: "Phone", width: "full", required: true } } },
    { id: "s2", config: { type: "question", field: { name: "address", type: "address", label: "Address", width: "full", required: true, maxLength: 20 } } },
  ],
} as unknown as FormEmbedConfig;

async function until(check: () => boolean) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
  throw new Error("timed out");
}

const roots: HTMLElement[] = [];

afterEach(() => {
  for (const root of roots.splice(0)) render(null, root);
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

function mount() {
  const onPreviewSubmit = vi.fn<(payload: FormLinkPayload) => void>();
  const config = resolveContactConfig({
    formId: "f1",
    id: "e1",
    preview: true,
    _formConfig: formConfig,
    onPreviewSubmit,
  });
  const root = document.createElement("div");
  document.body.appendChild(root);
  roots.push(root);
  render(<ContactForm config={config} containerRef={{ current: root }} />, root);
  const input = (name: string) => root.querySelector(`[data-fv-field="${name}"] input`) as HTMLInputElement;
  const type = (name: string, value: string) =>
    act(() => {
      input(name).value = value;
      input(name).dispatchEvent(new InputEvent("input", { bubbles: true }));
    });
  const submit = async () => {
    await act(() => {
      (root.querySelector("form") as HTMLFormElement).requestSubmit();
    });
    await until(() => onPreviewSubmit.mock.calls.length > 0);
    return onPreviewSubmit.mock.calls[0]![0];
  };
  return { root, type, submit };
}

describe("contact form address field", () => {
  it("sends a picked address's parts as preData._addressComponents", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [suggestion] })));
    const { root, type, submit } = mount();
    await until(() => root.querySelector("form") !== null);
    await type("phone", "(415) 555-0132");
    await type("address", "70 Wash");
    await until(() => root.querySelector('[role="option"]') !== null);
    await act(() => {
      (root.querySelector('[role="option"]') as HTMLElement).click();
    });
    const payload = await submit();
    // The authored 20-character limit does not refuse a longer picked address.
    expect(payload.preData).toMatchObject({ address: label, _addressComponents: components });
  });

  it("sends parts for a typed address that a suggestion stands for", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [building] })));
    const { root, type, submit } = mount();
    await until(() => root.querySelector("form") !== null);
    await type("phone", "(415) 555-0132");
    await type("address", "70 Wash");
    await until(() => root.querySelector('[role="option"]') !== null);
    const payload = await submit();
    expect(payload.preData).toMatchObject({ address: buildingLabel, _addressComponents: components });
  });

  it("sends a typed address without parts", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [] })));
    const { root, type, submit } = mount();
    await until(() => root.querySelector("form") !== null);
    await type("phone", "(415) 555-0132");
    await type("address", "12 Main St");
    const payload = await submit();
    expect(payload.preData?.address).toBe("12 Main St");
    expect(payload.preData).not.toHaveProperty("_addressComponents");
  });
});
