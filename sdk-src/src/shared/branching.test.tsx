// @vitest-environment happy-dom

import { render } from "preact";
import { describe, expect, it, vi } from "vitest";
import * as v from "valibot";

import { evaluateCondition, reachableScreenIds, visibleFieldNames } from "./branching.js";
import { buildFormSchema } from "./validation.js";
import { EmbedFormInner } from "./components/embed-form-inner.js";
import type { FormEmbedConfig, FormEmbedField, FormEmbedNavigation } from "./types.js";

const equal = (path: string, value: unknown) => ({
  all: [{ fact: "formData", path: `$.${path}`, operator: "equal", value }],
});

function screen(id: string, field: Partial<FormEmbedField> & { name: string }) {
  return {
    id,
    config: {
      type: "question" as const,
      field: { type: "text", label: field.name, width: "full", required: false, ...field } as FormEmbedField,
    },
  };
}

/**
 * The Front & Center estimate form: DIY visitors are asked whether they need
 * help measuring, everyone else goes straight on to contact details.
 *
 *   intro → install ─(diy)→ measuring → phone
 *                  └─────(default)────↗
 */
const navigation: FormEmbedNavigation = {
  entryScreenId: "intro",
  edges: [
    { id: "e1", sourceScreenId: "intro", targetScreenId: "install", priority: 0 },
    { id: "e2", sourceScreenId: "install", targetScreenId: "measuring", priority: 0, condition: equal("install", "diy") },
    { id: "e3", sourceScreenId: "install", targetScreenId: "phone", priority: 1 },
    { id: "e4", sourceScreenId: "measuring", targetScreenId: "phone", priority: 0 },
  ],
};

const options = [
  { label: "I'm a DIY", value: "diy" },
  { label: "Install it for me", value: "pro" },
];

const embedConfig: FormEmbedConfig = {
  id: "embed",
  name: "Embed",
  formId: "form",
  navigation,
  screens: [
    screen("install", { name: "install", type: "radio", required: true, options }),
    screen("measuring", {
      name: "measuring",
      type: "radio",
      required: true,
      options: [{ label: "I need help measuring", value: "yes" }],
    }),
    screen("phone", { name: "phone", type: "phone", required: true }),
  ],
};

describe("evaluateCondition", () => {
  it("matches like the widget", () => {
    expect(evaluateCondition(equal("a", "x"), { a: "x" })).toBe(true);
    expect(evaluateCondition(equal("a", "x"), { a: "y" })).toBe(false);
    expect(evaluateCondition({ any: [] }, {})).toBe(false);
    expect(evaluateCondition({ all: [] }, {})).toBe(true);
    expect(evaluateCondition({ all: [{ path: "$.n", operator: "greaterThan", value: 3 }] }, { n: 4 })).toBe(true);
    expect(evaluateCondition({ all: [{ path: "$.n", operator: "notEqual", value: 3 }] }, {})).toBe(false);
    expect(evaluateCondition(null, {})).toBe(false);
  });
});

describe("reachableScreenIds", () => {
  it("takes the default edge while the question is unanswered", () => {
    expect([...reachableScreenIds(navigation, {})]).toEqual(["intro", "install", "phone"]);
  });

  it("follows the branch the answer selects", () => {
    expect([...reachableScreenIds(navigation, { install: "diy" })]).toEqual(["intro", "install", "measuring", "phone"]);
  });

  it("ignores skip edges and stops on a cycle", () => {
    const cyclic: FormEmbedNavigation = {
      entryScreenId: "a",
      edges: [
        { id: "s", sourceScreenId: "a", targetScreenId: "c", priority: 0, label: "skip" },
        { id: "1", sourceScreenId: "a", targetScreenId: "b", priority: 1 },
        { id: "2", sourceScreenId: "b", targetScreenId: "a", priority: 0 },
      ],
    };
    expect([...reachableScreenIds(cyclic, {})]).toEqual(["a", "b"]);
  });
});

describe("visibleFieldNames", () => {
  it("shows every field of a linear form", () => {
    const linear = { ...embedConfig, navigation: null };
    expect([...visibleFieldNames(linear, {})]).toEqual(["install", "measuring", "phone"]);
  });

  it("reveals the branch question once its answer is given", () => {
    expect([...visibleFieldNames(embedConfig, { install: "" })]).toEqual(["install", "phone"]);
    expect([...visibleFieldNames(embedConfig, { install: "diy" })]).toEqual(["install", "measuring", "phone"]);
  });

  it("routes on prefilled answers", () => {
    expect(visibleFieldNames(embedConfig, {}, { install: "diy" }).has("measuring")).toBe(true);
  });

  it("compares a prefilled number as a number", () => {
    const numeric: FormEmbedConfig = {
      ...embedConfig,
      screens: [screen("size", { name: "size", type: "number" }), embedConfig.screens[1]],
      navigation: {
        entryScreenId: "size",
        edges: [
          {
            id: "a",
            sourceScreenId: "size",
            targetScreenId: "measuring",
            priority: 0,
            condition: { all: [{ path: "$.size", operator: "greaterThan", value: 3 }] },
          },
        ],
      },
    };
    expect(visibleFieldNames(numeric, {}, { size: "4" }).has("measuring")).toBe(true);
    expect(visibleFieldNames(numeric, {}, { size: "2" }).has("measuring")).toBe(false);
  });

  it("matches preview screens split from one multi-question screen", () => {
    const split = {
      ...embedConfig,
      screens: [embedConfig.screens[0], { ...embedConfig.screens[1], id: "measuring:0" }, embedConfig.screens[2]],
    };
    expect(visibleFieldNames(split, { install: "diy" }).has("measuring")).toBe(true);
  });

  it("always shows the phone field", () => {
    const unreachable = { ...embedConfig, navigation: { entryScreenId: "nowhere", edges: [] } };
    expect([...visibleFieldNames(unreachable, {})]).toEqual(["phone"]);
  });
});

describe("buildFormSchema with branching", () => {
  const fields = embedConfig.screens.map((s) => s.config.field);
  /** Raw input, as the form store holds it — what branching judges. */
  let raw: Record<string, unknown> = {};
  const schema = buildFormSchema(fields, false, (name) => visibleFieldNames(embedConfig, raw).has(name));
  const parse = (input: Record<string, unknown>) => v.safeParse(schema, (raw = input));

  it("does not require a question on a branch that wasn't taken", () => {
    expect(parse({ install: "pro", measuring: "", phone: "(555) 234-5678" }).success).toBe(true);
  });

  it("requires it once the branch is taken", () => {
    const result = parse({ install: "diy", measuring: "", phone: "(555) 234-5678" });
    expect(result.success).toBe(false);
    expect(v.flatten(result.issues!).nested).toEqual({ measuring: ["Measuring is required"] });
  });

  it("routes on the raw input, not the transformed value", () => {
    // A blank number transforms to 0, which must not take the `count = 0` branch.
    const zeroBranch: FormEmbedConfig = {
      ...embedConfig,
      screens: [
        screen("count", { name: "count", type: "number" }),
        screen("why", { name: "why", required: true }),
        screen("phone", { name: "phone", type: "phone", required: true }),
      ],
      navigation: {
        entryScreenId: "count",
        edges: [
          { id: "a", sourceScreenId: "count", targetScreenId: "why", priority: 0, condition: equal("count", 0) },
          { id: "b", sourceScreenId: "count", targetScreenId: "phone", priority: 1 },
          { id: "c", sourceScreenId: "why", targetScreenId: "phone", priority: 0 },
        ],
      },
    };
    let input: Record<string, unknown> = {};
    const zeroSchema = buildFormSchema(
      zeroBranch.screens.map((s) => s.config.field),
      false,
      (name) => visibleFieldNames(zeroBranch, input).has(name),
    );

    input = { count: "", why: "", phone: "(555) 234-5678" };
    expect(v.safeParse(zeroSchema, input).success).toBe(true);

    input = { count: "0", why: "", phone: "(555) 234-5678" };
    expect(v.safeParse(zeroSchema, input).success).toBe(false);
  });
});

describe("EmbedFormInner with branching", () => {
  function renderForm(onSubmit = vi.fn()) {
    const container = document.createElement("div");
    document.body.append(container);
    render(
      <EmbedFormInner embedConfig={embedConfig} submitting={false} submitError="" onSubmit={onSubmit}>
        {null}
      </EmbedFormInner>,
      container,
    );
    return container;
  }

  // Not `.click()`: happy-dom builds an invalid selector from formisch's radio names.
  const pick = (container: HTMLElement, value: string) =>
    container.querySelector(`input[value="${value}"]`)!.dispatchEvent(new Event("change"));

  const fieldNames = (container: HTMLElement) =>
    [...container.querySelectorAll("[data-fv-field]")].map((el) => el.getAttribute("data-fv-field"));

  it("shows the branch question only after the answer that leads to it", async () => {
    const container = renderForm();
    expect(fieldNames(container)).toEqual(["install", "phone"]);

    pick(container, "diy");
    await new Promise((r) => setTimeout(r));
    expect(fieldNames(container)).toEqual(["install", "measuring", "phone"]);

    pick(container, "pro");
    await new Promise((r) => setTimeout(r));
    expect(fieldNames(container)).toEqual(["install", "phone"]);
  });

  it("submits without the hidden branch question, and doesn't send it", async () => {
    const onSubmit = vi.fn();
    const container = renderForm(onSubmit);
    pick(container, "pro");
    const phone = container.querySelector<HTMLInputElement>('[data-fv-field="phone"] input')!;
    phone.value = "(555) 234-5678";
    phone.dispatchEvent(new Event("input"));

    container.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true }));
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled());

    const fields = onSubmit.mock.calls[0][1] as FormEmbedField[];
    expect(fields.map((f) => f.name)).toEqual(["install", "phone"]);
  });
});
