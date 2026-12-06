// @vitest-environment happy-dom

import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EmbedFormInner } from "../embed-form-inner.js";
import type { FormEmbedConfig, FormEmbedField } from "../../types.js";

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

const addressField: FormEmbedField = {
  name: "address",
  type: "address",
  label: "Address",
  width: "full",
  required: false,
};

const config = {
  screens: [{ id: "s1", config: { type: "question", field: addressField } }],
} as unknown as FormEmbedConfig;

async function until(check: () => boolean) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
  throw new Error("timed out");
}

const mounted: HTMLElement[] = [];

/** `searchUrl: null` mounts without a search endpoint. */
function mount(searchUrl: string | null = "https://formvue.com") {
  const container = document.createElement("div");
  document.body.appendChild(container);
  mounted.push(container);
  const onSubmit = vi.fn();
  render(
    <EmbedFormInner
      embedConfig={config}
      submitting={false}
      submitError=""
      onSubmit={onSubmit}
      addressSearchUrl={searchUrl ?? undefined}
      formId="f"
    >
      {null}
    </EmbedFormInner>,
    container,
  );
  const input = container.querySelector("input") as HTMLInputElement;
  const type = (value: string) =>
    act(() => {
      input.value = value;
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    });
  const key = (k: string) =>
    act(() => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    });
  const submit = async () => {
    await act(() => {
      (container.querySelector("form") as HTMLFormElement).requestSubmit();
    });
    await until(() => onSubmit.mock.calls.length > 0);
    return onSubmit.mock.calls[0] as [Record<string, unknown>, FormEmbedField[], ReadonlyMap<string, unknown>];
  };
  return { container, input, type, key, submit };
}

afterEach(() => {
  // Unmount, so a previous test's pending debounce cannot fetch into this one.
  for (const container of mounted.splice(0)) render(null, container);
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("AddressInput", () => {
  it("is a combobox that fills the address from a picked suggestion", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [suggestion] })));
    const { container, input, type, submit } = mount();
    expect(input.getAttribute("role")).toBe("combobox");
    await type("70 Wash");
    await until(() => container.querySelector('[role="option"]') !== null);
    await act(() => {
      (container.querySelector('[role="option"]') as HTMLElement).click();
    });
    expect(input.value).toBe(label);
    expect(input.getAttribute("aria-expanded")).toBe("false");
    const [values, , picks] = await submit();
    expect(values.address).toBe(label);
    // The unit rides on the pick for the shop checkout, never in `components`.
    expect(picks.get("address")).toEqual({ value: label, components, unit: "APT 5A" });
  });

  it("picks the highlighted suggestion with the keyboard", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [suggestion] })));
    const { container, input, type, key } = mount();
    await type("70 Wash");
    await until(() => container.querySelector('[role="option"]') !== null);
    await key("ArrowDown");
    expect(input.getAttribute("aria-activedescendant")).toBe("fv-address-suggestion-0");
    await key("Enter");
    expect(input.value).toBe(label);
  });

  it("never offers results for text the visitor has typed past", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [suggestion] })));
    const { container, type } = mount();
    await type("70 Wash");
    await until(() => container.querySelector('[role="option"]') !== null);
    await type("71 Wash");
    expect(container.querySelector('[role="option"]')).toBeNull();
    expect(container.textContent).toContain("Searching…");
  });

  it("drops the pick when the address is typed over", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [suggestion] })));
    const { container, type, submit } = mount();
    await type("70 Wash");
    await until(() => container.querySelector('[role="option"]') !== null);
    await act(() => {
      (container.querySelector('[role="option"]') as HTMLElement).click();
    });
    await type("12 Main St");
    const [values, , picks] = await submit();
    expect(values.address).toBe("12 Main St");
    expect(picks.has("address")).toBe(false);
  });

  it("does not search again when the list reopens on unchanged text", async () => {
    const fetchMock = vi.fn(async (_url: string) => Response.json({ suggestions: [suggestion] }));
    vi.stubGlobal("fetch", fetchMock);
    const { container, input, type, key } = mount();
    await type("70 Wash");
    await until(() => container.querySelector('[role="option"]') !== null);
    await key("Escape");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    await key("ArrowDown");
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(container.querySelector('[role="option"]')).not.toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("cancels an in-flight search the moment the text changes", async () => {
    // The first search hangs until aborted, then the abort would have answered
    // `unavailable` — it must not switch suggestions off for the new text.
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        signals.push(init!.signal!);
        if (signals.length === 1) {
          return new Promise<Response>((_resolve, reject) =>
            init!.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))),
          );
        }
        return Promise.resolve(Response.json({ suggestions: [suggestion] }));
      }),
    );
    const { container, input, type } = mount();
    await type("70 Wash");
    await until(() => signals.length === 1);
    await type("70 Washi");
    expect(signals[0]!.aborted).toBe(true);
    await until(() => container.querySelector('[role="option"]') !== null);
    expect(input.getAttribute("role")).toBe("combobox");
  });

  it("searches again when the text returns to a cancelled query", async () => {
    // 70 Wash is in flight, a keystroke cancels it, and the visitor deletes
    // that keystroke before the debounce settles: 70 Wash still needs an answer.
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        calls += 1;
        if (calls === 1) {
          return new Promise<Response>((_resolve, reject) =>
            init!.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))),
          );
        }
        return Promise.resolve(Response.json({ suggestions: [suggestion] }));
      }),
    );
    const { container, type } = mount();
    await type("70 Wash");
    await until(() => calls === 1);
    await type("70 Washi");
    await type("70 Wash");
    await until(() => container.querySelector('[role="option"]') !== null);
    expect(calls).toBe(2);
  });

  it("never searches stale text when typing reopens the list", async () => {
    // Focus left mid-search (the list closes and the request is cancelled);
    // the next keystroke reopens the list before the debounce settles. Only
    // the text actually on screen may be searched.
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        urls.push(decodeURIComponent(url.split("q=")[1] ?? ""));
        if (urls.length === 1) {
          return new Promise<Response>((_resolve, reject) =>
            init!.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))),
          );
        }
        return Promise.resolve(Response.json({ suggestions: [suggestion] }));
      }),
    );
    const { container, input, type } = mount();
    await type("70 Wash");
    await until(() => urls.length === 1);
    await act(() => {
      input.dispatchEvent(new FocusEvent("blur"));
    });
    await type("70 Washi");
    await until(() => container.querySelector('[role="option"]') !== null);
    expect(urls).toEqual(["70 Wash", "70 Washi"]);
  });

  it("submits a typed address as the suggestion it stands for", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [building] })));
    const { container, input, type, submit } = mount();
    await type("70 Wash");
    await until(() => container.querySelector('[role="option"]') !== null);
    // No click: the sole suggestion is what the text stands for.
    const [values, , picks] = await submit();
    expect(input.value).toBe(buildingLabel);
    expect(values.address).toBe(buildingLabel);
    expect(picks.get("address")).toEqual({ value: buildingLabel, components });
  });

  it("does not settle unit-less text on a suggestion with a unit", async () => {
    // "70 Wash" never named APT 5A; picking it would invent the unit.
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [suggestion] })));
    const { container, type, submit } = mount();
    await type("70 Wash");
    await until(() => container.querySelector('[role="option"]') !== null);
    const [values, , picks] = await submit();
    expect(values.address).toBe("70 Wash");
    expect(picks.has("address")).toBe(false);
  });

  it("keeps typed text that stands for no single suggestion", async () => {
    const other = {
      ...suggestion,
      mapbox_id: "b",
      line1: "70 Washington Ave",
      components: { ...components, primary_line: "70 Washington Ave" },
    };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [suggestion, other] })));
    const { container, type, submit } = mount();
    await type("70 Wash");
    await until(() => container.querySelectorAll('[role="option"]').length === 2);
    const [values, , picks] = await submit();
    expect(values.address).toBe("70 Wash");
    expect(picks.has("address")).toBe(false);
  });

  it("picks on Enter with nothing highlighted when the text stands for one suggestion", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [building] })));
    const { container, input, type, key } = mount();
    await type("70 Wash");
    await until(() => container.querySelector('[role="option"]') !== null);
    expect(input.getAttribute("aria-activedescendant")).toBeNull();
    await key("Enter");
    expect(input.value).toBe(buildingLabel);
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });

  it("never overrides an explicit pick on submit", async () => {
    const other = {
      ...suggestion,
      mapbox_id: "b",
      line1: "70 Washington Ave",
      components: { ...components, primary_line: "70 Washington Ave" },
    };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ suggestions: [suggestion, other] })));
    const { container, type, submit } = mount();
    await type("70 Wash");
    await until(() => container.querySelectorAll('[role="option"]').length === 2);
    await act(() => {
      (container.querySelectorAll('[role="option"]')[1] as HTMLElement).click();
    });
    const [, , picks] = await submit();
    expect((picks.get("address") as { components: { primary_line: string } }).components.primary_line).toBe(
      "70 Washington Ave",
    );
  });

  it("dims lower-confidence suggestions and flags an unverified unit", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ suggestions: [{ ...suggestion, confidence: "low", unit_extrapolated: true }] }),
      ),
    );
    const { container, type } = mount();
    await type("70 Wash");
    await until(() => container.querySelector('[role="option"]') !== null);
    const option = container.querySelector('[role="option"]') as HTMLElement;
    expect(option.className).toContain("opacity-60");
    expect(option.textContent).toContain("unit not verified");
  });

  it("becomes a plain text box when search is unavailable", async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response("", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    const { input, type } = mount();
    await type("70 Wash");
    await until(() => input.getAttribute("role") === null);
    expect(input.getAttribute("aria-expanded")).toBeNull();
    await type("70 Washington St");
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual(["https://formvue.com/api/ga?q=70%20Wash"]);
  });

  it("is plain text with no search URL", () => {
    const { input } = mount(null);
    expect(input.getAttribute("role")).toBeNull();
  });
});
