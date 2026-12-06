// @vitest-environment happy-dom
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as v from "valibot";

import { EmbedFormInner } from "../embed-form-inner.js";
import { buildFormSchema } from "../../validation.js";
import type { FormEmbedConfig, FormEmbedField } from "../../types.js";

const options = [{ label: "Plumbing", value: "plumbing" }, { label: "Heating", value: "heating" }];
const mounted: HTMLElement[] = [];
afterEach(() => {
  for (const container of mounted.splice(0)) {
    render(null, container);
    container.remove();
  }
});

function mount(field: FormEmbedField) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  mounted.push(container);
  const onSubmit = vi.fn();
  const config = { id: "test", formId: "form", screens: [{ id: "services", config: { type: "question", field } }] } as FormEmbedConfig;
  act(() => render(<EmbedFormInner embedConfig={config} submitting={false} submitError="" onSubmit={onSubmit}>{null}</EmbedFormInner>, container));
  const toggle = (index: number, checked: boolean) => act(() => {
    const input = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[index];
    input.checked = checked;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const submit = async () => act(async () => {
    container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  return { container, onSubmit, toggle, submit };
}

describe.each(["checkbox", "pillCheckbox"] as const)("%s options", (type) => {
  const field: FormEmbedField = { name: "services", type, label: "Services", options, width: "full", required: true };

  it("renders all options and submits selected values as an array", async () => {
    const form = mount(field);
    expect(form.container.textContent).toContain("Plumbing");
    expect(form.container.textContent).toContain("Heating");
    form.toggle(0, true);
    form.toggle(1, true);
    await form.submit();
    expect(form.onSubmit).toHaveBeenCalledTimes(1);
    expect(form.onSubmit.mock.calls[0][0].services).toEqual(["plumbing", "heating"]);
    form.toggle(0, false);
    await form.submit();
    expect(form.onSubmit).toHaveBeenCalledTimes(2);
    expect(form.onSubmit.mock.calls[1][0].services).toEqual(["heating"]);
  });

  it("names the option group and connects its description to each choice", () => {
    const form = mount({ ...field, description: "Select the services you need" });
    const group = form.container.querySelector("fieldset")!;
    expect(group.querySelector("legend")!.textContent).toContain("Services");
    const descriptionId = group.getAttribute("aria-describedby")!;
    expect(document.getElementById(descriptionId)?.textContent).toBe("Select the services you need");
    for (const input of group.querySelectorAll("input")) {
      expect(input.getAttribute("aria-describedby")).toBe(descriptionId);
    }
  });

  it("replaces the selection when multiple selections are disabled", async () => {
    const form = mount({ ...field, multiSelect: false });
    form.toggle(0, true);
    form.toggle(1, true);
    await form.submit();
    expect(form.onSubmit.mock.calls[0][0].services).toEqual(["heating"]);
  });

  it("requires a selection and rejects multiple values in single-select mode", () => {
    const schema = buildFormSchema([{ ...field, multiSelect: false }]);
    expect(v.safeParse(schema, { services: [] }).success).toBe(false);
    expect(v.safeParse(schema, { services: ["plumbing", "heating"] }).success).toBe(false);
    expect(v.safeParse(schema, { services: ["plumbing"] }).success).toBe(true);
  });
});

it("preserves boolean answers on Checkbox screens without options", async () => {
  const form = mount({ name: "agree", type: "checkbox", label: "Agree", width: "full", required: true });
  expect(form.container.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
  form.toggle(0, true);
  await form.submit();
  expect(form.onSubmit.mock.calls[0][0].agree).toBe(true);
});
