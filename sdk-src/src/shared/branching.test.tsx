// @vitest-environment happy-dom

import { render } from "preact";
import { describe, expect, it, vi } from "vitest";
import * as v from "valibot";

import { evaluateCondition, reachableScreenIds, visibleFieldNames, withRequiredScreens } from "./branching.js";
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
    expect(reachableScreenIds(navigation, {})).toEqual(new Set(["intro", "install", "phone"]));
  });

  it("follows the branch the answer selects", () => {
    expect(reachableScreenIds(navigation, { install: "diy" })).toEqual(new Set(["intro", "install", "measuring", "phone"]));
  });

  it("shows where branches converge before the question that splits them is answered", () => {
    // The glass-quote form: both service answers lead on to the name and
    // address, and the question has no default edge.
    const converging: FormEmbedNavigation = {
      entryScreenId: "entry",
      edges: [
        { id: "1", sourceScreenId: "entry", targetScreenId: "service", priority: 0 },
        { id: "2", sourceScreenId: "service", targetScreenId: "cutting", priority: 1, condition: equal("service", "cutting") },
        { id: "3", sourceScreenId: "service", targetScreenId: "other", priority: 2, condition: equal("service", "other") },
        { id: "4", sourceScreenId: "cutting", targetScreenId: "cutting_details", priority: 0 },
        { id: "5", sourceScreenId: "cutting_details", targetScreenId: "name", priority: 0 },
        { id: "6", sourceScreenId: "other", targetScreenId: "name", priority: 0 },
        { id: "7", sourceScreenId: "name", targetScreenId: "address", priority: 0 },
      ],
    };

    expect(reachableScreenIds(converging, {})).toEqual(new Set(["entry", "service", "name", "address"]));
    expect(reachableScreenIds(converging, { service: "cutting" })).toEqual(new Set([
      "entry", "service", "cutting", "cutting_details", "name", "address",
    ]));
  });

  it("follows an answered question with no match to its default edge", () => {
    expect(reachableScreenIds(navigation, { install: "other" })).toEqual(new Set(["intro", "install", "phone"]));
  });

  it("decides each question on its own when several are unanswered", () => {
    const nested: FormEmbedNavigation = {
      entryScreenId: "a",
      edges: [
        { id: "1", sourceScreenId: "a", targetScreenId: "b", priority: 0, condition: equal("a", "x") },
        { id: "2", sourceScreenId: "a", targetScreenId: "c", priority: 1 },
        { id: "3", sourceScreenId: "b", targetScreenId: "d", priority: 0, condition: equal("b", "y") },
        { id: "4", sourceScreenId: "b", targetScreenId: "e", priority: 1 },
        { id: "5", sourceScreenId: "d", targetScreenId: "e", priority: 0 },
        { id: "6", sourceScreenId: "c", targetScreenId: "e", priority: 0 },
      ],
    };

    expect(reachableScreenIds(nested, {})).toEqual(new Set(["a", "e"]));
    expect(reachableScreenIds(nested, { a: "x" })).toEqual(new Set(["a", "b", "e"]));
    expect(reachableScreenIds(nested, { a: "x", b: "y" })).toEqual(new Set(["a", "b", "d", "e"]));
  });

  it("drops a branch an answer already rules out", () => {
    // `pro AND size = large` can't match once the visitor said DIY, even with
    // `size` unanswered — so it can't take them past the address.
    const ruledOut: FormEmbedNavigation = {
      entryScreenId: "service",
      edges: [
        {
          id: "1",
          sourceScreenId: "service",
          targetScreenId: "done",
          priority: 0,
          condition: {
            all: [
              { path: "$.service", operator: "equal", value: "pro" },
              { path: "$.size", operator: "equal", value: "large" },
            ],
          },
        },
        { id: "2", sourceScreenId: "service", targetScreenId: "address", priority: 1 },
        { id: "3", sourceScreenId: "address", targetScreenId: "done", priority: 0 },
      ],
    };

    expect(reachableScreenIds(ruledOut, { service: "diy" })).toEqual(new Set(["service", "address", "done"]));
    expect(reachableScreenIds(ruledOut, {})).toEqual(new Set(["service", "done"]));
  });

  it("keeps the screens after a loop's exit, whichever branch reaches it", () => {
    // a splits on an unanswered question into b or c; b leads to c, and c
    // either loops back to b ("add another") or exits to d.
    for (const order of [["b", "c"], ["c", "b"]]) {
      const loop: FormEmbedNavigation = {
        entryScreenId: "a",
        edges: [
          { id: "1", sourceScreenId: "a", targetScreenId: order[0], priority: 0, condition: equal("a", "x") },
          { id: "2", sourceScreenId: "a", targetScreenId: order[1], priority: 1, condition: equal("a", "y") },
          { id: "3", sourceScreenId: "b", targetScreenId: "c", priority: 0 },
          { id: "4", sourceScreenId: "c", targetScreenId: "b", priority: 0, condition: equal("again", "yes") },
          { id: "5", sourceScreenId: "c", targetScreenId: "d", priority: 1 },
        ],
      };
      expect(reachableScreenIds(loop, {})).toEqual(new Set(["a", "c", "d"]));
      // Taking the branch into b passes every screen; the one into c skips b.
      const intoB = order[0] === "b" ? "x" : "y";
      expect(reachableScreenIds(loop, { a: intoB, again: "no" })).toEqual(new Set(["a", "b", "c", "d"]));
    }
  });

  it("stays fast when unanswered splits pile up and loop back", () => {
    // 30 diamonds in a row, each splitting on an unanswered question, then a
    // loop back to the start. Walking every path would be 2^30 walks.
    const edges: FormEmbedNavigation["edges"] = [];
    for (let i = 0; i < 30; i++) {
      edges.push(
        { id: `l${i}`, sourceScreenId: `s${i}`, targetScreenId: `l${i}`, priority: 0, condition: equal(`q${i}`, "l") },
        { id: `r${i}`, sourceScreenId: `s${i}`, targetScreenId: `r${i}`, priority: 1, condition: equal(`q${i}`, "r") },
        { id: `lj${i}`, sourceScreenId: `l${i}`, targetScreenId: `s${i + 1}`, priority: 0 },
        { id: `rj${i}`, sourceScreenId: `r${i}`, targetScreenId: `s${i + 1}`, priority: 0 },
      );
    }
    edges.push(
      { id: "back", sourceScreenId: "s30", targetScreenId: "s0", priority: 0, condition: equal("again", "yes") },
      { id: "end", sourceScreenId: "s30", targetScreenId: "end", priority: 1 },
    );

    const started = performance.now();
    const reached = reachableScreenIds({ entryScreenId: "s0", edges }, {});
    expect(performance.now() - started).toBeLessThan(500);
    expect(reached.has("s15")).toBe(true);
    expect(reached.has("end")).toBe(true);
    expect(reached.has("l15")).toBe(false);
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
    expect(reachableScreenIds(cyclic, {})).toEqual(new Set(["a", "b"]));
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

  it("always shows a screen the embed requires", () => {
    const required = { ...embedConfig, config: { requiredScreenIds: ["measuring"] } };
    expect([...visibleFieldNames(required, { install: "pro" })]).toEqual(["install", "measuring", "phone"]);
  });
});

describe("withRequiredScreens", () => {
  const zip = screen("zip", { name: "zip", required: false });

  it("marks the screens the embed requires as required, preview splits included", () => {
    const result = withRequiredScreens({
      ...embedConfig,
      screens: [{ ...zip, id: "zip:0" }, embedConfig.screens[2]],
      config: { requiredScreenIds: ["zip"] },
    });
    expect(result.screens.map((s) => s.config.field.required)).toEqual([true, true]);
  });

  it("leaves an embed without required screens unchanged", () => {
    const plain = { ...embedConfig, screens: [zip] };
    expect(withRequiredScreens(plain)).toBe(plain);
  });

  it("ignores a required list that is not an array", () => {
    const bad = { ...embedConfig, config: { requiredScreenIds: "measuring" as unknown as string[] } };
    expect(withRequiredScreens(bad)).toBe(bad);
    expect(visibleFieldNames(bad, { install: "pro" }).has("measuring")).toBe(false);
  });

  it("blocks the submit while a required screen is blank", () => {
    const fields = withRequiredScreens({
      ...embedConfig,
      navigation: null,
      screens: [zip],
      config: { requiredScreenIds: ["zip"] },
    }).screens.map((s) => s.config.field);
    const schema = buildFormSchema(fields);
    expect(v.safeParse(schema, { zip: "" }).success).toBe(false);
    expect(v.safeParse(schema, { zip: "78701" }).success).toBe(true);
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

describe("checkbox option routing", () => {
  const contains = (value: string) => ({ all: [{ fact: "formData", path: "$.services", operator: "contains", value }] });
  const graph: FormEmbedNavigation = {
    entryScreenId: "services",
    edges: [
      { id: "heating", sourceScreenId: "services", targetScreenId: "heating", priority: 2, condition: contains("heating") },
      { id: "plumbing", sourceScreenId: "services", targetScreenId: "plumbing", priority: 1, condition: contains("plumbing") },
      { id: "fallback", sourceScreenId: "services", targetScreenId: "fallback", priority: 3 },
    ],
  };

  it("matches selected options and uses priority for multiple matches", () => {
    const reached = reachableScreenIds(graph, { services: ["heating", "plumbing"] });
    expect(reached.has("plumbing")).toBe(true);
    expect(reached.has("heating")).toBe(false);
    expect(reached.has("fallback")).toBe(false);
  });

  it("uses the fallback when no option is selected", () => {
    expect(reachableScreenIds(graph, { services: [] }).has("fallback")).toBe(true);
  });
});
