// @vitest-environment happy-dom

import { render } from "preact";
import { act } from "preact/test-utils";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  (globalThis as any).__FORMVUE_API_URL__ = "https://api.formvue.test";
  (globalThis as any).__FORMVUE_SHARE_URL__ = "https://formvue.test";
});

import { resolveContactConfig } from "../config.js";
import type { FormEmbedConfig, FormEmbedField, FormLinkPayload } from "../types.js";
import { resolveSmsSent, useEmbedForm } from "./use-embed-form.js";

const FIELDS: FormEmbedField[] = [
  { name: "first name", type: "text", label: "First name", width: "full", required: true },
  { name: "city", type: "text", label: "City", width: "full", required: false },
  { name: "phone", type: "phone", label: "Phone", width: "full", required: true },
];

const FORM_CONFIG: FormEmbedConfig = {
  id: "emb_test",
  name: "Test",
  formId: "form_test",
  screens: FIELDS.map((field, i) => ({
    id: `s${i}`,
    config: { type: "question", field },
  })),
};

function submit(
  prefill: Record<string, string>,
  values: Record<string, unknown>,
  submittedFields: FormEmbedField[] = FIELDS,
): FormLinkPayload {
  const onPreviewSubmit = vi.fn();
  const config = resolveContactConfig({
    formId: "form_test",
    id: "emb_test",
    preview: true,
    prefill,
    _formConfig: FORM_CONFIG,
    onPreviewSubmit,
  } as any);

  let form!: ReturnType<typeof useEmbedForm>;
  function Probe() {
    form = useEmbedForm({ config, containerRef: { current: null } });
    return null;
  }

  const container = document.createElement("div");
  act(() => render(<Probe />, container));
  act(() => form.handleFormSubmit(values, submittedFields));

  expect(onPreviewSubmit).toHaveBeenCalledTimes(1);
  return onPreviewSubmit.mock.calls[0][0];
}

describe("useEmbedForm submission", () => {
  it("sends prefill answers in preData next to the typed fields", () => {
    const payload = submit(
      { source: "Google/Search Engine", measure_assistance_needed: "assistance" },
      { "first name": "Ryan", city: "", phone: "5126216356" },
    );

    expect(payload.preData).toEqual({
      source: "Google/Search Engine",
      measure_assistance_needed: "assistance",
      "first name": "Ryan",
      city: "",
      phone: "+15126216356",
    });
    expect(payload.metadata.source).toBeUndefined();
  });

  it("lets a typed value win over a prefill for the same field", () => {
    const payload = submit({ "first name": "Prefilled" }, { "first name": "Ryan", phone: "5126216356" });

    expect(payload.preData?.["first name"]).toBe("Ryan");
  });

  it("keeps a prefill when the matching optional field is left blank", () => {
    const payload = submit({ city: "austin" }, { "first name": "Ryan", city: "", phone: "5126216356" });

    expect(payload.preData?.city).toBe("austin");
  });

  it("drops a prefill for an embed question on a branch the visitor didn't take", () => {
    // `city` is hidden by branching, so the form submits without it.
    const payload = submit(
      { city: "austin", source: "Google" },
      { "first name": "Ryan", phone: "5126216356" },
      FIELDS.filter((f) => f.name !== "city"),
    );

    expect(payload.preData).not.toHaveProperty("city");
    expect(payload.preData?.source).toBe("Google");
  });
});

describe("resolveSmsSent", () => {
  const off = { config: { sendSMS: false } } as unknown as FormEmbedConfig;
  const on = { config: {} } as unknown as FormEmbedConfig;
  const plain = { couponMode: false, shouldRedirect: false };

  it("follows the embed's SMS setting", () => {
    expect(resolveSmsSent(on, plain)).toBe(true);
    expect(resolveSmsSent(null, plain)).toBe(true);
    expect(resolveSmsSent(off, plain)).toBe(false);
  });

  it("is true in coupon mode, which texts the link on confirm", () => {
    expect(resolveSmsSent(off, { couponMode: true, shouldRedirect: false })).toBe(true);
  });

  it("is false when the mobile redirect skipped the SMS", () => {
    expect(resolveSmsSent(on, { couponMode: false, shouldRedirect: true })).toBe(false);
    expect(resolveSmsSent(on, { couponMode: true, shouldRedirect: true })).toBe(false);
  });
});


it("keeps selected checkbox options as arrays in preData", () => {
  const services: FormEmbedField = {
    name: "services", type: "checkbox", label: "Services", required: false, width: "full",
    options: [{ label: "Plumbing", value: "plumbing" }],
  };
  const payload = submit({}, { phone: "5126216356", services: ["plumbing"] }, [...FIELDS, services]);
  expect(payload.preData.services).toEqual(["plumbing"]);
});
