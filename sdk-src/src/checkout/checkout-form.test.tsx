// @vitest-environment happy-dom

import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

const device = vi.hoisted(() => {
  (globalThis as any).__FORMVUE_API_URL__ = "https://api.formvue.test";
  (globalThis as any).__FORMVUE_SHARE_URL__ = "https://formvue.test";
  return { mobile: false };
});

vi.mock("../shared/detect.js", () => ({ isDesktop: () => !device.mobile }));

import {
  CHECKOUT_MESSAGES,
  CheckoutForm,
  formatPriceCents,
  offerDiscountCents,
  saveLabel,
  stepForRefusedField,
} from "./checkout-form.js";
import { resolveContactConfig } from "../shared/config.js";
import { catalogPickIssue, catalogSteps, pickForStyle, settlePick } from "./product-page.js";

// The checkout embed end to end over a mocked network: embed config (type
// `checkout`, offer key) → offer → Contact → Style (and Color) → Offer
// (price, terms, action) → form link → checkout link → redirect.

const LINK_ID = "7a2b9c4d-1e3f-4a5b-8c6d-9e0f1a2b3c4d";
const FORM = "f1~ABCD1234";
const PHONE_DESCRIPTION = "The description the form sets on its phone field.";
const components = { primary_line: "70 Washington St", city: "Brooklyn", state: "NY", zip_code: "11201" };
const suggestion = (zip = "11201") => ({
  mapbox_id: "a",
  line1: "70 Washington St APT 5A",
  line2: `Brooklyn, New York ${zip}, United States`,
  confidence: "high" as const,
  unit_extrapolated: false,
  secondary_line: "APT 5A",
  components: { ...components, zip_code: zip },
});

const screens = [
  { id: "s1", config: { type: "question", field: { name: "name", type: "text", label: "Name", width: "full", required: true } } },
  { id: "s2", config: { type: "question", field: { name: "email", type: "email", label: "Email", width: "full", required: true } } },
  { id: "s3", config: { type: "question", field: { name: "phone", type: "phone", label: "Phone", description: PHONE_DESCRIPTION, width: "full", required: true } } },
  { id: "s4", config: { type: "question", field: { name: "address", type: "address", label: "Address", width: "full", required: true } } },
];

const offer = {
  key: "sample_door",
  ctaLabel: "Order my sample door",
  pitch: "Free shipping",
  choice: { label: "Door style", options: ["Shaker – White", "Slab – Black"] },
};

async function until(check: () => boolean) {
  for (let i = 0; i < 150; i++) {
    if (check()) return;
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
  throw new Error("timed out");
}

const roots: HTMLElement[] = [];
afterEach(() => {
  device.mobile = false;
  for (const root of roots.splice(0)) render(null, root);
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

type Call = { url: string; body: string };

function mount({
  embed = { type: "checkout", config: { offerKey: "sample_door", title: "Order your sample door" } } as Record<string, unknown>,
  offers = [offer] as unknown[] | ((n: number) => unknown[] | Promise<unknown[]>),
  pick = suggestion(),
  checkout = (_n: number) => Response.json({ url: "https://shop.example.com/pay/1" }),
  av = async (): Promise<Response> => new Response("down", { status: 503 }),
  analytics = undefined as unknown,
  ingest = async (): Promise<Response> => new Response("{}"),
} = {}) {
  const seen: Call[] = [];
  let checkouts = 0;
  let offerReads = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const body = input instanceof Request ? await input.clone().text() : String(init?.body ?? "");
      seen.push({ url, body });
      if (url.includes("/api/fs/")) return Response.json({ id: "e1", name: "Sample door", formId: FORM, screens, ...embed });
      if (url.includes("/api/so/"))
        return Response.json({
          offers: typeof offers === "function" ? await offers(++offerReads) : offers,
          ...(analytics === undefined ? {} : { analytics }),
        });
      if (url.includes("/i/v0/e/")) return ingest();
      if (url.includes("/api/ga")) return Response.json({ suggestions: [pick] });
      if (url.includes("/api/av")) return av();
      if (url.includes("/api/fl")) return Response.json({ id: LINK_ID });
      if (url.includes("/api/sc/")) return checkout(++checkouts);
      return new Response("{}", { status: 404 });
    }),
  );
  const config = resolveContactConfig({ formId: "f1", id: "ABCD1234", mobileRedirect: false });
  const navigate = vi.fn();
  const wait = vi.fn(async () => {});
  const root = document.createElement("div");
  document.body.appendChild(root);
  roots.push(root);
  render(<CheckoutForm config={config} containerRef={{ current: root }} navigate={navigate} wait={wait} />, root);
  const input = (name: string) => root.querySelector(`[data-fv-field="${name}"] input`) as HTMLInputElement;
  const type = (name: string, value: string) =>
    act(() => {
      input(name).value = value;
      input(name).dispatchEvent(new InputEvent("input", { bubbles: true }));
    });
  const calls = (part: string) => seen.filter((c) => c.url.includes(part));
  // A plain choice's tile grid.
  const pickStyle = (value: string) =>
    act(() => {
      (root.querySelector(`[data-fv-checkout-choice] [data-fv-checkout-tile="${value}"]`) as HTMLButtonElement).click();
    });
  const picked = () =>
    root.querySelector('[data-fv-checkout-choice] [aria-checked="true"]')?.getAttribute("data-fv-checkout-tile") ?? null;
  const fill = async () => {
    await until(() => root.querySelector("[data-fv-checkout]") !== null);
    await type("name", "Jane Doe");
    await type("email", "jane@example.com");
    await type("phone", "(618) 464-5652");
    await type("address", "70 Wash");
    await until(() => root.querySelector('[role="option"]') !== null);
    await act(() => {
      (root.querySelector('[role="option"]') as HTMLElement).click();
    });
  };
  const step = () => root.querySelector("[data-fv-checkout-step]")?.getAttribute("data-fv-checkout-step");
  const stepForm = () =>
    root.querySelector(step() === "contact" ? "#fv-checkout-form" : `#fv-checkout-${step()}`) as HTMLFormElement;
  // Enter on the current step: a submit with no button named.
  const submit = () =>
    act(() => {
      stepForm().requestSubmit();
    });
  const continueButton = () => root.querySelector("[data-fv-checkout-continue]") as HTMLButtonElement;
  const back = () =>
    act(() => {
      (root.querySelector("[data-fv-checkout-back]") as HTMLButtonElement).click();
    });
  /** Press Continue and wait for `to`. */
  const next = async (to: string) => {
    await act(() => {
      continueButton().click();
    });
    await until(() => step() === to);
  };
  /** Fill the contact step, choose the style (if given) and arrive on the offer step. */
  const toOffer = async (style?: string) => {
    await fill();
    await next("style");
    if (style) await pickStyle(style);
    await next("offer");
  };
  const text = (selector: string) => root.querySelector(selector)?.textContent ?? null;
  return { root, calls, fill, submit, pickStyle, picked, navigate, wait, step, next, back, toOffer, continueButton, input, text };
}

/** The header every step shares: title, progress text, filled progress segments. */
const header = (m: ReturnType<typeof mount>) => ({
  title: m.text("[data-fv-checkout-title]"),
  progress: m.text("[data-fv-checkout-progress]"),
  filled: m.root.querySelectorAll(".fvc-bar .on").length,
});


describe("checkout embed", () => {
  it("is personalized for the offer and walks contact → style → offer", async () => {
    const m = mount();
    await until(() => m.root.querySelector("[data-fv-checkout]") !== null);
    expect(m.step()).toBe("contact");
    expect(header(m)).toEqual({ title: "Order your sample door", progress: "Step 1 of 3", filled: 1 });
    // The offer's pitch under the title (the embed has no description).
    expect(m.text("[data-fv-checkout-description]")).toBe("Free shipping");
    expect(m.root.querySelector("[data-fv-checkout-choice]")).toBeNull();
    expect(m.continueButton().textContent).toBe(CHECKOUT_MESSAGES.continue);
    expect(m.calls("/api/so/")[0]!.url).toBe("https://formvue.test/api/so/f1~ABCD1234?surface=embed_checkout");

    await m.fill();
    await m.next("style");
    expect(header(m)).toEqual({ title: "Pick a door style", progress: "Step 2 of 3", filled: 2 });
    expect(m.root.querySelectorAll(".fvc-bar span")).toHaveLength(3);
    expect(m.root.querySelector("[data-fv-checkout-description]")).toBeNull();
    // A plain choice: label-only tiles in a radio group, nothing chosen for the visitor.
    const grid = m.root.querySelector("[data-fv-checkout-choice]")!;
    expect(grid.getAttribute("role")).toBe("radiogroup");
    expect(grid.getAttribute("aria-label")).toBe("Door style");
    expect([...grid.querySelectorAll("[data-fv-checkout-tile]")].map((t) => t.textContent)).toEqual(offer.choice.options);
    expect(grid.querySelectorAll("img")).toHaveLength(0);
    expect(m.picked()).toBeNull();
    await m.pickStyle("Slab – Black");
    expect(m.picked()).toBe("Slab – Black");
    // No "Selected:" line: the checked tile says it.
    expect(m.root.textContent).not.toContain("Selected:");
    await m.next("offer");
    expect(header(m)).toEqual({ title: "Review your order", progress: "Step 3 of 3", filled: 3 });
    // No summary card: the pick was the previous steps'.
    expect(m.root.querySelector("[data-fv-checkout-summary]")).toBeNull();
    expect(m.root.querySelector('[role="radiogroup"]')).toBeNull();
    const submits = m.root.querySelectorAll('button[type="submit"]');
    expect(submits).toHaveLength(1);
    expect(submits[0]!.textContent).toBe("Order my sample door");
    // Nothing is created before the last step's action.
    expect(m.calls("/api/fl")).toHaveLength(0);
    expect(m.calls("/api/sc/")).toHaveLength(0);
  });

  it("shows no eyebrow above the title, even when Revenue sends the offer's name, and Back returns to the style step", async () => {
    const m = mount({ offers: [{ ...offer, label: "Measure Together" }] });
    const noEyebrow = () => {
      expect(m.root.querySelector("[data-fv-checkout-eyebrow], .fvc-eyebrow")).toBeNull();
      expect(m.root.textContent).not.toContain("Measure Together");
    };
    await m.fill();
    noEyebrow();
    await m.next("style");
    noEyebrow();
    await m.pickStyle("Slab – Black");
    await m.next("offer");
    noEyebrow();
    expect(m.root.querySelector("[data-fv-checkout-edit]")).toBeNull();
    await m.back();
    expect(m.step()).toBe("style");
    expect(m.picked()).toBe("Slab – Black");
    // The step's title takes focus.
    expect(document.activeElement).toBe(m.root.querySelector("[data-fv-checkout-title]"));
  });

  it("scrolls to the top of the form on every step change, and not on the first render", async () => {
    const scrolled = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => {});
    try {
      const m = mount();
      await m.fill();
      expect(scrolled).not.toHaveBeenCalled();
      await m.next("style");
      expect(scrolled).toHaveBeenCalledTimes(1);
      expect(scrolled).toHaveBeenLastCalledWith({ block: "start", behavior: "smooth" });
      await m.back();
      expect(scrolled).toHaveBeenCalledTimes(2);
    } finally {
      scrolled.mockRestore();
    }
  });

  it("a plain choice with one option asks nothing and shows it on the offer step", async () => {
    const m = mount({ offers: [{ ...offer, choice: { ...offer.choice, options: ["Shaker – Baja"] } }] });
    await m.fill();
    expect(header(m).progress).toBe("Step 1 of 2");
    await m.next("offer");
    expect(m.text("[data-fv-checkout-item-name]")).toBe("Shaker – Baja");
    expect(m.root.querySelector("[data-fv-checkout-item] img")).toBeNull();
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body).choice).toBe("Shaker – Baja");
  });

  it("a named plain offer with one option leads with the offer's name", async () => {
    const m = mount({
      offers: [{ ...offer, label: "Sample door", pitch: "Free shipping", choice: { ...offer.choice, options: ["Shaker – Baja"] } }],
    });
    await m.fill();
    await m.next("offer");
    expect(m.text("[data-fv-checkout-item-name]")).toBe("Sample door");
    expect(m.text("[data-fv-checkout-item-detail]")).toBe("Shaker – Baja");
    expect(m.text("[data-fv-checkout-item-note]")).toBe("Free shipping");
  });

  it("asks for the style on the style step before going on", async () => {
    const m = mount();
    await m.fill();
    await m.next("style");
    await act(() => {
      m.continueButton().click();
    });
    await until(() => m.root.textContent!.includes("Choose your door style."));
    expect(m.step()).toBe("style");
    expect(m.calls("/api/fl")).toHaveLength(0);
  });

  it("Back keeps every answer, and Continue walks forward again", async () => {
    const m = mount();
    await m.toOffer("Slab – Black");
    await m.back();
    expect(m.step()).toBe("style");
    expect(m.picked()).toBe("Slab – Black");
    await m.back();
    expect(m.step()).toBe("contact");
    expect(m.input("name").value).toBe("Jane Doe");
    expect(m.input("email").value).toBe("jane@example.com");
    expect(m.input("address").value).toContain("70 Washington St");
    await m.next("style");
    await m.next("offer");
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.calls("/api/fl")).toHaveLength(1);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body).choice).toBe("Slab – Black");
  });

  it("creates the form link, then the checkout link, and redirects", async () => {
    const m = mount();
    await m.toOffer("Slab – Black");
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.navigate).toHaveBeenCalledWith("https://shop.example.com/pay/1");
    expect(m.calls("/api/fl")).toHaveLength(1);
    // The platform's sidecar is unchanged: no unit key of ours.
    expect(JSON.parse(m.calls("/api/fl")[0]!.body).preData._addressComponents).toEqual(components);
    const sc = m.calls("/api/sc/")[0]!;
    expect(sc.url).toBe("https://formvue.test/api/sc/f1~ABCD1234?surface=embed_checkout");
    expect(JSON.parse(sc.body)).toMatchObject({
      offer: "sample_door",
      choice: "Slab – Black",
      formLinkId: LINK_ID,
      contact: { email: "jane@example.com", name: "Jane Doe", phone: "+16184645652" },
      shippingAddress: { line1: "70 Washington St", line2: "APT 5A", state: "NY", postalCode: "11201", country: "US" },
    });
  });

  it("refuses an address outside the US on the contact step", async () => {
    const m = mount({ pick: suggestion("M5H 1A1") });
    await m.fill();
    await act(() => {
      m.continueButton().click();
    });
    await until(() => m.root.textContent!.includes("United States"));
    expect(m.step()).toBe("contact");
    expect(m.calls("/api/fl")).toHaveLength(0);
  });

  it("shows it is unavailable for another embed type or a missing offer", async () => {
    const contact = mount({ embed: { type: "contact", config: { offerKey: "sample_door" } } });
    await until(() => contact.root.textContent!.includes(CHECKOUT_MESSAGES.unavailable));
    expect(contact.calls("/api/so/")).toHaveLength(0);
    render(null, contact.root);

    const gone = mount({ offers: [] });
    await until(() => gone.root.textContent!.includes(CHECKOUT_MESSAGES.unavailable));
    expect(gone.root.querySelector("form")).toBeNull();
  });

  it("retries a short in_progress, then redirects", async () => {
    const m = mount({
      checkout: (n) =>
        n === 1
          ? Response.json({ code: "in_progress", retryAfterMs: 3000 }, { status: 409 })
          : Response.json({ url: "https://shop.example.com/pay/2" }),
    });
    await m.toOffer("Slab – Black");
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.wait).toHaveBeenCalledWith(3000);
    expect(m.calls("/api/sc/")).toHaveLength(2);
    expect(m.calls("/api/fl")).toHaveLength(1);
  });

  it("explains a passing failure and retries only the checkout on Try again", async () => {
    let answer = Response.json({ code: "shop_unavailable" }, { status: 502 });
    const m = mount({ checkout: () => answer.clone() });
    await m.toOffer("Slab – Black");
    await m.submit();
    await until(() => m.root.textContent!.includes(CHECKOUT_MESSAGES.generic));

    answer = Response.json({ url: "https://shop.example.com/pay/3" });
    await act(() => {
      (Array.from(m.root.querySelectorAll("button")).find((b) => b.textContent === "Try again") as HTMLButtonElement).click();
    });
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.calls("/api/fl")).toHaveLength(1);
    expect(m.calls("/api/sc/")).toHaveLength(2);
  });

  const tryAgain = (root: HTMLElement) =>
    Array.from(root.querySelectorAll("button")).find((b) => b.textContent === "Try again");

  it("says too many attempts for a rate limit, and offers Try again", async () => {
    const m = mount({ checkout: () => Response.json({ code: "rate_limited", retryAfterMs: 600_000 }, { status: 429 }) });
    await m.toOffer("Slab – Black");
    await m.submit();
    await until(() => m.root.textContent!.includes(CHECKOUT_MESSAGES.tooMany));
    expect(tryAgain(m.root)).toBeDefined();
  });

  it("offers no Try again for an answer that will not change", async () => {
    for (const [code, message] of [
      ["already_ordered", CHECKOUT_MESSAGES.alreadyOrdered],
      ["offer_not_found", CHECKOUT_MESSAGES.unavailable],
      ["shop_not_connected", CHECKOUT_MESSAGES.unavailable],
    ] as const) {
      const m = mount({ checkout: () => Response.json({ code }, { status: 409 }) });
      await m.toOffer("Slab – Black");
      await m.submit();
      await until(() => m.root.textContent!.includes(message));
      expect(tryAgain(m.root), code).toBeUndefined();
      render(null, m.root);
    }
  });

  it("maps a refused field to the step that holds it", () => {
    expect(stepForRefusedField("contact.email")).toBe("contact");
    expect(stepForRefusedField("shippingAddress.postalCode")).toBe("contact");
    expect(stepForRefusedField(undefined)).toBe("contact");
    expect(stepForRefusedField("choice")).toBe("style");
    expect(stepForRefusedField("choice.style")).toBe("style");
    expect(stepForRefusedField("choice.color")).toBe("color");
    expect(stepForRefusedField("termsAcceptedVersion")).toBe("offer");
  });

  it("an invalid_request takes the visitor back to the step of the refused field, answers kept", async () => {
    for (const [field, to] of [
      ["contact.email", "contact"],
      ["shippingAddress", "contact"],
      [undefined, "contact"],
      ["choice", "style"],
      // A plain choice has no Color step: a refused colour is the Style step's.
      ["choice.color", "style"],
    ] as const) {
      const m = mount({
        checkout: (n) =>
          n === 1
            ? Response.json({ code: "invalid_request", ...(field ? { field } : {}) }, { status: 400 })
            : Response.json({ url: "https://shop.example.com/pay/4" }),
      });
      await m.toOffer("Slab – Black");
      await m.submit();
      await until(() => m.step() === to && m.root.textContent!.includes(CHECKOUT_MESSAGES.checkDetails));
      expect(m.root.querySelector("[data-fv-checkout-placing]"), String(field)).toBeNull();
      if (to === "contact") {
        expect(m.input("email").value).toBe("jane@example.com");
        await m.next("style");
      } else {
        expect(m.picked()).toBe("Slab – Black");
      }
      // The message belongs to the refusal: moving on clears it.
      await m.next("offer");
      expect(m.root.textContent).not.toContain(CHECKOUT_MESSAGES.checkDetails);
      await m.submit();
      await until(() => m.navigate.mock.calls.length > 0);
      expect(m.navigate).toHaveBeenCalledWith("https://shop.example.com/pay/4");
      expect(m.calls("/api/fl")).toHaveLength(2);
      render(null, m.root);
    }
  });

  it("refuses an email the order cannot carry on the contact step", async () => {
    const m = mount();
    await m.fill();
    const long = `${"a".repeat(193)}@example.com`; // 205 characters
    await act(() => {
      const input = m.root.querySelector('[data-fv-field="email"] input') as HTMLInputElement;
      input.value = long;
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    });
    await act(() => {
      m.continueButton().click();
    });
    await until(() => m.root.textContent!.includes("Enter a valid email address."));
    expect(m.step()).toBe("contact");
    expect(m.calls("/api/fl")).toHaveLength(0);
    expect(m.root.querySelector("[data-fv-checkout-placing]")).toBeNull();
  });

  it("shows every field even when the source form's branching would hide them", async () => {
    // The graph enters on a question this embed does not show and routes
    // straight to phone: unpruned, only the phone field would render.
    const navigation = {
      entryScreenId: "q0",
      edges: [{ id: "e1", sourceScreenId: "q0", targetScreenId: "s3", condition: null, priority: 0 }],
    };
    const m = mount({ embed: { type: "checkout", config: { offerKey: "sample_door" }, navigation } });
    await m.toOffer("Slab – Black");
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body).contact.email).toBe("jane@example.com");
  });

  it("requires the phone even when the source form marks it optional", async () => {
    const optional = screens.map((s) =>
      s.id === "s3" ? { ...s, config: { ...s.config, field: { ...s.config.field, required: false } } } : s,
    );
    const m = mount({ embed: { type: "checkout", config: { offerKey: "sample_door" }, screens: optional } });
    await m.fill();
    await act(() => {
      const input = m.root.querySelector('[data-fv-field="phone"] input') as HTMLInputElement;
      input.value = "";
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    });
    await act(() => {
      m.continueButton().click();
    });
    await until(() => m.root.querySelector('[data-fv-field="phone"] [aria-invalid="true"], [data-fv-field="phone"] input[aria-invalid="true"]') !== null);
    expect(m.step()).toBe("contact");
    expect(m.calls("/api/fl")).toHaveLength(0);
  });

  it("is unavailable when the form does not ask for an address", async () => {
    const m = mount({ embed: { type: "checkout", config: { offerKey: "sample_door" }, screens: screens.slice(0, 3) } });
    await until(() => m.root.textContent!.includes(CHECKOUT_MESSAGES.unavailable));
    expect(m.calls("/api/so/")).toHaveLength(0);
  });

  it("while the address is verified Continue is off, and a second press moves nothing", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const m = mount({
      embed: { type: "checkout", config: { offerKey: "sample_door" }, minimumAddressResolution: "street" },
      av: async () => {
        await gate;
        return new Response("down", { status: 503 });
      },
    });
    await m.fill();
    await act(() => {
      m.continueButton().click();
    });
    await until(() => m.calls("/api/av").length > 0);
    expect(m.continueButton().disabled).toBe(true);
    // A press that slips through anyway (Enter, a stale enable) is dropped.
    await act(() => {
      m.continueButton().disabled = false;
      m.continueButton().click();
    });
    const verifications = m.calls("/api/av").length;
    await act(() => {
      release();
    });
    await until(() => m.step() === "style");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(m.calls("/api/av")).toHaveLength(verifications);
    expect(m.step()).toBe("style");
    expect(m.calls("/api/fl")).toHaveLength(0);
  });
});

describe("checkout embed: bundle offer (price + terms)", () => {
  const terms = {
    label: "Terms and Conditions of the Measure Together Program",
    url: "https://shop.example.com/terms-and-conditions/",
    version: "2026-11-11",
  };
  const bundle = {
    key: "measure_together_bundle",
    ctaLabel: "Order Measure Together",
    pitch: "You measure, we calculate your door sizes",
    choice: { label: "Door style", options: ["Shaker – White", "Slab – Black"] },
    priceCents: 2000,
    terms,
  };
  const bundleEmbed = { type: "checkout", config: { offerKey: "measure_together_bundle" } };

  const cta = (root: HTMLElement) => root.querySelector('button[type="submit"]') as HTMLButtonElement;
  const termsBox = (root: HTMLElement) =>
    root.querySelector("[data-fv-checkout-terms] input") as HTMLInputElement;
  const check = (root: HTMLElement) =>
    act(() => {
      termsBox(root).click();
    });

  it("formats whole dollars without cents", () => {
    expect(formatPriceCents(2000)).toBe("$20");
    expect(formatPriceCents(1999)).toBe("$19.99");
    expect(formatPriceCents(0)).toBe("$0");
  });

  it("shows the price line and the terms link on the offer step", async () => {
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await m.fill();
    expect(m.root.querySelector("[data-fv-checkout-terms]")).toBeNull();
    expect(m.text("[data-fv-checkout-description]")).toBe("You measure, we calculate your door sizes");
    await m.next("style");
    await m.pickStyle("Shaker – White");
    await m.next("offer");
    expect(m.text("[data-fv-checkout-price]")).toBe("$20");
    expect(m.root.querySelector("[data-fv-checkout-terms-hint]")!.textContent).toBe(CHECKOUT_MESSAGES.agreeHint);
    const link = m.root.querySelector("[data-fv-checkout-terms] a") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe(terms.url);
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noopener");
    expect(link.textContent).toBe(terms.label);
    expect(m.text("[data-fv-checkout-terms]")).toBe(`I agree to the ${terms.label}.`);
    expect(m.root.textContent!.toLowerCase()).not.toMatch(/discount|save|off\b|video/);
  });

  it("keeps the CTA disabled and posts nothing until the terms are checked", async () => {
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await m.toOffer("Shaker – White");
    expect(cta(m.root).disabled).toBe(true);
    // A submit that bypasses the button (Enter key) is refused by the handler.
    await m.submit();
    await until(() => m.root.textContent!.includes(CHECKOUT_MESSAGES.acceptTerms));
    expect(m.calls("/api/fl")).toHaveLength(0);
    expect(m.calls("/api/sc/")).toHaveLength(0);

    await check(m.root);
    expect(cta(m.root).disabled).toBe(false);
    expect(m.root.querySelector("[data-fv-checkout-terms-hint]")).toBeNull();
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body)).toMatchObject({
      offer: "measure_together_bundle",
      choice: "Shaker – White",
      termsAcceptedVersion: "2026-11-11",
    });
  });

  it("keeps the tick across Back and Continue", async () => {
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await m.toOffer("Shaker – White");
    await check(m.root);
    await m.back();
    await m.next("offer");
    expect(termsBox(m.root).checked).toBe(true);
    expect(cta(m.root).disabled).toBe(false);
  });

  it("returns to the offer step on terms_required, unchecked, with the offers read again", async () => {
    const m = mount({
      embed: bundleEmbed,
      offers: [bundle],
      checkout: (n) =>
        n === 1
          ? Response.json({ code: "terms_required", message: "Accept the current terms." }, { status: 400 })
          : Response.json({ url: "https://shop.example.com/pay/9" }),
    });
    await m.toOffer("Shaker – White");
    await check(m.root);
    await m.submit();
    await until(() => m.root.textContent!.includes(CHECKOUT_MESSAGES.termsChanged));
    expect(m.step()).toBe("offer");
    expect(termsBox(m.root).checked).toBe(false);
    expect(cta(m.root).disabled).toBe(true);
    await until(() => m.calls("/api/so/").length === 2);
    await until(() => !termsBox(m.root).disabled);
    expect(m.navigate).not.toHaveBeenCalled();

    await check(m.root);
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.navigate).toHaveBeenCalledWith("https://shop.example.com/pay/9");
    expect(JSON.parse(m.calls("/api/sc/")[1]!.body).termsAcceptedVersion).toBe("2026-11-11");
  });

  it("binds acceptance to the terms version shown: a refetch with new terms needs a new tick", async () => {
    const v2 = { ...bundle, terms: { ...terms, version: "2026-12-01" } };
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const m = mount({
      embed: bundleEmbed,
      offers: async (n) => {
        if (n === 1) return [bundle];
        await gate; // the refetch after terms_required is slow
        return [v2];
      },
      checkout: (n) =>
        n === 1
          ? Response.json({ code: "terms_required", message: "Accept the current terms." }, { status: 400 })
          : Response.json({ url: "https://shop.example.com/pay/9" }),
    });
    await m.toOffer("Shaker – White");
    await check(m.root);
    await m.submit();
    await until(() => m.root.textContent!.includes(CHECKOUT_MESSAGES.termsChanged));
    await until(() => m.calls("/api/so/").length === 2);

    // While the new terms load, the old ones cannot be accepted.
    expect(termsBox(m.root).disabled).toBe(true);
    expect(cta(m.root).disabled).toBe(true);
    await check(m.root);
    expect(termsBox(m.root).checked).toBe(false);
    await m.submit();
    expect(m.calls("/api/sc/")).toHaveLength(1);

    await act(() => {
      release();
    });
    await until(() => !termsBox(m.root).disabled);
    expect(termsBox(m.root).checked).toBe(false);
    expect(cta(m.root).disabled).toBe(true);
    await m.submit();
    expect(m.calls("/api/sc/")).toHaveLength(1);

    await check(m.root);
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.calls("/api/sc/")).toHaveLength(2);
    expect(JSON.parse(m.calls("/api/sc/")[1]!.body).termsAcceptedVersion).toBe("2026-12-01");
  });

  it("a ticked box does not survive a change of the terms version", async () => {
    const v2 = { ...bundle, terms: { ...terms, version: "2026-12-01" } };
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const m = mount({
      embed: bundleEmbed,
      offers: async (n) => {
        if (n === 1) return [bundle];
        await gate;
        return [v2];
      },
      checkout: (n) =>
        n === 1
          ? Response.json({ code: "terms_required", message: "Accept the current terms." }, { status: 400 })
          : Response.json({ url: "https://shop.example.com/pay/9" }),
    });
    await m.toOffer("Shaker – White");
    await check(m.root);
    await m.submit();
    await until(() => m.calls("/api/so/").length === 2);
    // Even a tick that slips through on the old version reads as unticked once
    // the new version is shown.
    await act(() => {
      termsBox(m.root).disabled = false;
      termsBox(m.root).click();
    });
    await act(() => {
      release();
    });
    await until(() => m.root.querySelector("[data-fv-checkout-terms] a") !== null && !termsBox(m.root).disabled);
    expect(termsBox(m.root).checked).toBe(false);
    expect(cta(m.root).disabled).toBe(true);
  });

  it("sends one request for a double click", async () => {
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await m.toOffer("Shaker – White");
    await check(m.root);
    await act(() => {
      cta(m.root).click();
      cta(m.root).click();
    });
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.calls("/api/fl")).toHaveLength(1);
    expect(m.calls("/api/sc/")).toHaveLength(1);
  });

  it("an offer without price or terms renders and posts exactly as before", async () => {
    const m = mount();
    await m.toOffer("Slab – Black");
    expect(m.root.querySelector("[data-fv-checkout-price]")).toBeNull();
    expect(m.root.querySelector("[data-fv-checkout-terms]")).toBeNull();
    expect(cta(m.root).disabled).toBe(false);
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body)).not.toHaveProperty("termsAcceptedVersion");
  });

  it("an offer without linkPriceCents keeps one button and today's form link flags", async () => {
    for (const mobile of [false, true]) {
      device.mobile = mobile;
      const m = mount({ embed: bundleEmbed, offers: [bundle] });
      await m.toOffer("Shaker – White");
      expect(m.root.querySelectorAll('button[type="submit"]')).toHaveLength(1);
      expect(m.root.querySelector("[data-fv-checkout-option]")).toBeNull();
      expect(cta(m.root).textContent).toBe("Order Measure Together");
      await check(m.root);
      await m.submit();
      await until(() => m.navigate.mock.calls.length > 0);
      const fl = JSON.parse(m.calls("/api/fl")[0]!.body);
      expect(fl).not.toHaveProperty("sendSMS");
      expect(fl).not.toHaveProperty("sendReminderSMS");
      expect(fl.preData).not.toHaveProperty("_shopOffer");
      render(null, m.root);
    }
  });
});

describe("checkout embed: conditional offer (record a video / buy now)", () => {
  const terms = {
    label: "Terms and Conditions of the Measure Together Program",
    url: "https://shop.example.com/terms-and-conditions/",
    version: "2026-11-11",
  };
  const bundle = {
    key: "measure_together_bundle",
    ctaLabel: "Order Measure Together",
    choice: { label: "Door style", options: ["Shaker – White", "Slab – Black"] },
    priceCents: 22000,
    linkPriceCents: 2000,
    terms,
  };
  const bundleEmbed = { type: "checkout", config: { offerKey: "measure_together_bundle" } };

  const cta = (root: HTMLElement) => root.querySelector("[data-fv-checkout-cta]") as HTMLButtonElement;
  const radio = (root: HTMLElement, value: "link" | "buy") =>
    root.querySelector(`[data-fv-checkout-option="${value}"] input[type="radio"]`) as HTMLInputElement | null;
  const press = (button: HTMLButtonElement) =>
    act(() => {
      button.click();
    });
  const select = (m: ReturnType<typeof mount>, value: "link" | "buy") =>
    act(() => {
      radio(m.root, value)!.click();
    });
  /** Select the card, then press the step's one button. */
  const order = async (m: ReturnType<typeof mount>, value: "link" | "buy") => {
    await select(m, value);
    await press(cta(m.root));
  };
  const tick = (m: ReturnType<typeof mount>) =>
    act(() => {
      (m.root.querySelector("[data-fv-checkout-terms] input") as HTMLInputElement).click();
    });
  const ready = async (m: ReturnType<typeof mount>) => {
    await m.toOffer("Slab – Black");
    await tick(m);
  };
  const flBody = (m: ReturnType<typeof mount>) => JSON.parse(m.calls("/api/fl")[0]!.body);

  it("computes the discount from the offer's prices", () => {
    expect(offerDiscountCents({ priceCents: 22000, linkPriceCents: 2000 })).toBe(20000);
    expect(offerDiscountCents({ priceCents: 15050, linkPriceCents: 5000 })).toBe(10050);
    expect(offerDiscountCents({ linkPriceCents: 2000 })).toBeUndefined();
    expect(offerDiscountCents({ priceCents: 2000, linkPriceCents: 2000 })).toBeUndefined();
    expect(saveLabel(25000)).toBe("Save $250");
    expect(saveLabel(10050)).toBe("Save $100.50");
  });

  it("asks how to order on the offer step only: two radio cards, the video one selected, the badge computed", async () => {
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await m.fill();
    // The form's own phone description stays under the phone field.
    expect(m.text('[data-fv-field="phone"]')).toContain(PHONE_DESCRIPTION);
    await m.next("style");
    expect(radio(m.root, "link")).toBeNull();
    await m.pickStyle("Slab – Black");
    await m.next("offer");
    expect(header(m)).toEqual({ title: "Make a selection", progress: "Step 3 of 3", filled: 3 });
    const group = m.root.querySelector('[role="radiogroup"]') as HTMLElement;
    expect(m.root.querySelector(`#${group.getAttribute("aria-labelledby")}`)!.textContent).toBe(CHECKOUT_MESSAGES.howToOrder);
    expect(group.querySelectorAll('input[type="radio"]')).toHaveLength(2);
    expect(radio(m.root, "link")!.checked).toBe(true);
    expect(radio(m.root, "buy")!.checked).toBe(false);
    expect(m.text("[data-fv-checkout-save]")).toBe("Save $200");
    expect(m.text("[data-fv-checkout-link-price] b")).toBe("$20");
    expect(m.text("[data-fv-checkout-was]")).toBe("$220");
    const link = m.text('[data-fv-checkout-option="link"]')!;
    expect(link).toContain("We text you a link to a short form.");
    expect(link).toContain("Record a quick video of your space from your phone.");
    expect(link).toContain("Your $20 price is locked in.");
    const buy = m.root.querySelector('[data-fv-checkout-option="buy"]')!;
    expect(buy.querySelector(".fvc-card-h")!.firstChild!.textContent).toBe(CHECKOUT_MESSAGES.skipVideo);
    expect(buy.querySelector(".fvc-price")!.textContent).toBe("$220");
    expect(buy.querySelector(".fvc-sub")!.textContent).toBe(CHECKOUT_MESSAGES.skipVideoNote);
    // Prices stand alone: no "+ tax", in the text or the accessible names.
    expect(m.root.textContent!.toLowerCase()).not.toContain("tax");
    for (const el of m.root.querySelectorAll("[aria-label]")) expect(el.getAttribute("aria-label")!.toLowerCase()).not.toContain("tax");
    // One button, its label following the selected card.
    expect(m.root.querySelectorAll('button[type="submit"]')).toHaveLength(1);
    expect(cta(m.root).textContent).toBe(CHECKOUT_MESSAGES.textLink);
    await select(m, "buy");
    expect(radio(m.root, "buy")!.checked).toBe(true);
    expect(m.root.querySelector('[data-fv-checkout-option="buy"]')!.classList.contains("on")).toBe(true);
    expect(cta(m.root).textContent).toBe(CHECKOUT_MESSAGES.continueToCheckout);
  });

  it("on mobile the video card and button say the form opens; the form's phone description stays", async () => {
    device.mobile = true;
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await m.fill();
    expect(m.text('[data-fv-field="phone"]')).toContain(PHONE_DESCRIPTION);
    await m.next("style");
    await m.pickStyle("Slab – Black");
    await m.next("offer");
    expect(m.text('[data-fv-checkout-option="link"]')).toContain("We open a short form for you.");
    expect(cta(m.root).textContent).toBe(CHECKOUT_MESSAGES.openVideoForm);
  });

  it("the discount follows the offer's prices, never a fixed amount", async () => {
    const m = mount({ embed: bundleEmbed, offers: [{ ...bundle, priceCents: 15000, linkPriceCents: 5000 }] });
    await m.toOffer("Slab – Black");
    expect(m.text("[data-fv-checkout-save]")).toBe("Save $100");
    expect(m.root.querySelector("[data-fv-checkout-link-price]")!.textContent).toContain("$50");
    expect(m.root.querySelector("[data-fv-checkout-price]")!.textContent).toContain("$150");
    expect(m.text('[data-fv-checkout-option="link"]')).toContain("Your $50 price is locked in.");
  });

  it("keeps the button disabled, with the hint, until the terms are ticked", async () => {
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await m.toOffer("Slab – Black");
    expect(cta(m.root).disabled).toBe(true);
    expect(m.text("[data-fv-checkout-terms-hint]")).toBe(CHECKOUT_MESSAGES.agreeHint);
    await select(m, "buy");
    expect(cta(m.root).disabled).toBe(true);
    await tick(m);
    expect(cta(m.root).disabled).toBe(false);
    expect(m.root.querySelector("[data-fv-checkout-terms-hint]")).toBeNull();
    await select(m, "link");
    expect(cta(m.root).disabled).toBe(false);
  });

  it("asks for the style on the style step before either action", async () => {
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await m.fill();
    await m.next("style");
    await act(() => {
      m.continueButton().click();
    });
    await until(() => m.root.textContent!.includes("Choose your door style."));
    expect(m.step()).toBe("style");
    expect(m.calls("/api/fl")).toHaveLength(0);
  });

  it("desktop record-a-video: texts the marked link, places no order, shows the sent state", async () => {
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await ready(m);
    await order(m, "link");
    await until(() => m.root.querySelector("[data-fv-checkout-sent]") !== null);
    expect(m.root.textContent).toContain(CHECKOUT_MESSAGES.linkSent);
    // The sent screen: the link price alone, no eyebrow.
    expect(m.text("[data-fv-checkout-sent] p")).toBe("Complete the form from the link to get the discounted price of $20.");
    expect(m.root.textContent!.toLowerCase()).not.toContain("tax");
    expect(m.root.querySelector("[data-fv-checkout-eyebrow], .fvc-eyebrow")).toBeNull();
    const fl = flBody(m);
    expect(fl.sendSMS).toBe(true);
    expect(fl).not.toHaveProperty("sendReminderSMS");
    expect(fl.preData).toMatchObject({ _shopOffer: "measure_together_bundle", _shopChoice: "Slab – Black" });
    // Give a stray auto-order every chance to happen.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(m.calls("/api/sc/")).toHaveLength(0);
    expect(m.navigate).not.toHaveBeenCalled();
  });

  it("the sent state's smaller full-price button orders on the existing link only", async () => {
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await ready(m);
    await order(m, "link");
    await until(() => m.root.querySelector("[data-fv-checkout-sent]") !== null);
    const smaller = m.root.querySelector("[data-fv-checkout-sent] [data-fv-checkout-buy-now]") as HTMLButtonElement;
    expect(smaller.textContent).toContain(CHECKOUT_MESSAGES.buyNowAfterLink);
    expect(smaller.textContent).toContain("$220");
    await press(smaller);
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.calls("/api/fl")).toHaveLength(1);
    expect(m.calls("/api/sc/")).toHaveLength(1);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body)).toMatchObject({
      offer: "measure_together_bundle",
      formLinkId: LINK_ID,
      choice: "Slab – Black",
      termsAcceptedVersion: "2026-11-11",
    });
  });

  it("a rejected attempt leaves nothing behind: the next one follows the card selected then", async () => {
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await m.toOffer("Slab – Black");
    await select(m, "buy");
    // No tick yet: a press that slips through is refused.
    await act(() => {
      cta(m.root).disabled = false;
      cta(m.root).click();
    });
    await until(() => m.root.textContent!.includes(CHECKOUT_MESSAGES.acceptTerms));
    expect(m.calls("/api/fl")).toHaveLength(0);
    await select(m, "link");
    await tick(m);
    await m.submit(); // Enter: the selected card decides
    await until(() => m.root.querySelector("[data-fv-checkout-sent]") !== null);
    const fl = flBody(m);
    expect(fl.sendSMS).toBe(true);
    expect(fl.preData._shopOffer).toBe("measure_together_bundle");
    expect(m.calls("/api/sc/")).toHaveLength(0);
  });

  it("a second press in the same tick sends no second link", async () => {
    const m = mount({ embed: bundleEmbed, offers: [bundle] });
    await ready(m);
    await act(() => {
      cta(m.root).click();
      radio(m.root, "buy")!.click();
      cta(m.root).click();
    });
    await until(() => m.root.querySelector("[data-fv-checkout-sent]") !== null);
    expect(m.calls("/api/fl")).toHaveLength(1);
    expect(flBody(m).preData._shopOffer).toBe("measure_together_bundle");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(m.calls("/api/sc/")).toHaveLength(0);
  });

  it("address verification happens on the contact step: the link goes out with the verified answers", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const m = mount({
      embed: { ...bundleEmbed, minimumAddressResolution: "street" },
      offers: [bundle],
      av: async () => {
        await gate;
        return new Response("down", { status: 503 });
      },
    });
    await m.fill();
    await act(() => {
      m.continueButton().click();
    });
    await until(() => m.calls("/api/av").length > 0);
    expect(m.continueButton().disabled).toBe(true);
    await act(() => {
      m.continueButton().disabled = false;
      m.continueButton().click();
    });
    await act(() => {
      release();
    });
    await until(() => m.step() === "style");
    await m.pickStyle("Slab – Black");
    await m.next("offer");
    await tick(m);
    await order(m, "link");
    await until(() => m.root.querySelector("[data-fv-checkout-sent]") !== null);
    expect(m.calls("/api/fl")).toHaveLength(1);
    const fl = flBody(m);
    expect(fl.sendSMS).toBe(true);
    expect(fl).not.toHaveProperty("sendReminderSMS");
    expect(fl.preData._shopOffer).toBe("measure_together_bundle");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(m.calls("/api/sc/")).toHaveLength(0);
  });

  it("desktop texts the video link even when the embed's SMS is off", async () => {
    const m = mount({
      embed: { type: "checkout", config: { offerKey: "measure_together_bundle", sendSMS: false } },
      offers: [bundle],
    });
    await m.fill();
    expect(m.text('[data-fv-field="phone"]')).toContain(PHONE_DESCRIPTION);
    await m.next("style");
    await m.pickStyle("Slab – Black");
    await m.next("offer");
    expect(m.text('[data-fv-checkout-option="link"]')).toContain("We text you a link to a short form.");
    expect(cta(m.root).textContent).toBe(CHECKOUT_MESSAGES.textLink);
    await tick(m);
    await order(m, "link");
    await until(() => m.root.querySelector("[data-fv-checkout-sent]") !== null);
    expect(m.root.textContent).toContain(CHECKOUT_MESSAGES.linkSent);
    expect(m.root.querySelector("[data-fv-checkout-sent] [data-fv-checkout-buy-now]")).not.toBeNull();
    expect(m.root.querySelector(`[data-fv-checkout-sent] a[href*="tid="]`)).toBeNull();
    const fl = flBody(m);
    expect(fl.sendSMS).toBe(true);
    expect(fl).not.toHaveProperty("sendReminderSMS");
    expect(fl.preData).toMatchObject({ _shopOffer: "measure_together_bundle", _shopChoice: "Slab – Black" });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(m.calls("/api/sc/")).toHaveLength(0);
  });

  it("mobile record-a-video: a silent marked link, then straight to the form, no order", async () => {
    device.mobile = true;
    const assign = vi.fn();
    const original = Object.getOwnPropertyDescriptor(window, "location");
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...window.location, set href(url: string) { assign(url); } },
    });
    try {
      const m = mount({ embed: bundleEmbed, offers: [bundle] });
      await ready(m);
      await order(m, "link");
      await until(() => assign.mock.calls.length > 0);
      expect(new URL(assign.mock.calls[0]![0]).searchParams.get("tid")).toBe(LINK_ID);
      const fl = flBody(m);
      expect(fl.sendSMS).toBe(false);
      expect(fl).not.toHaveProperty("sendReminderSMS");
      expect(fl.preData._shopOffer).toBe("measure_together_bundle");
      expect(m.calls("/api/sc/")).toHaveLength(0);
    } finally {
      if (original) Object.defineProperty(window, "location", original);
    }
  });

  it("buy now: a link with no SMS and no reminder, then the full-price order (desktop and mobile)", async () => {
    for (const mobile of [false, true]) {
      device.mobile = mobile;
      const m = mount({ embed: bundleEmbed, offers: [bundle] });
      await ready(m);
      await order(m, "buy");
      await until(() => m.navigate.mock.calls.length > 0);
      const fl = flBody(m);
      expect(fl.sendSMS).toBe(false);
      expect(fl.sendReminderSMS).toBe(false);
      expect(fl.preData).not.toHaveProperty("_shopOffer");
      expect(fl.preData).not.toHaveProperty("_shopChoice");
      expect(JSON.parse(m.calls("/api/sc/")[0]!.body)).toMatchObject({
        formLinkId: LINK_ID,
        choice: "Slab – Black",
        termsAcceptedVersion: "2026-11-11",
      });
      render(null, m.root);
    }
  });

  it("terms_required after skip-the-video returns to the offer step with both cards, the selection kept", async () => {
    const m = mount({
      embed: bundleEmbed,
      offers: [bundle],
      checkout: (n) =>
        n === 1
          ? Response.json({ code: "terms_required" }, { status: 400 })
          : Response.json({ url: "https://shop.example.com/pay/9" }),
    });
    await ready(m);
    await order(m, "buy");
    await until(() => m.step() === "offer" && m.root.textContent!.includes(CHECKOUT_MESSAGES.termsChanged));
    expect(m.root.querySelector("[data-fv-checkout-placing]")).toBeNull();
    expect(radio(m.root, "link")).not.toBeNull();
    expect(radio(m.root, "buy")!.checked).toBe(true);
    expect(cta(m.root).disabled).toBe(true);
    await until(() => !(m.root.querySelector("[data-fv-checkout-terms] input") as HTMLInputElement).disabled);
    await tick(m);
    await press(cta(m.root));
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.calls("/api/fl")).toHaveLength(2);
  });
});

describe("checkout embed: catalog choice (style and color steps)", () => {
  const img = (name: string) => `https://shop.example.com/img/${name}.jpg`;
  const catalogOffer = {
    key: "sample_door",
    ctaLabel: "Order my sample door",
    pitch: "See and feel the finish before you order.",
    choice: {
      label: "Sample door",
      styles: [
        {
          key: "shaker",
          label: "Shaker",
          imageUrl: img("shaker"),
          colors: [
            { key: "tidal", label: "Tidal", imageUrl: img("shaker-tidal"), swatchUrl: img("swatch-tidal") },
            { key: "pewter", label: "Pewter", imageUrl: img("shaker-pewter"), swatchUrl: img("swatch-pewter") },
            { key: "white", label: "White" },
          ],
        },
        {
          key: "raised",
          label: "Raised",
          imageUrl: img("raised"),
          colors: [
            { key: "white", label: "White", swatchUrl: img("swatch-white") },
            { key: "pewter", label: "Pewter", imageUrl: img("raised-pewter") },
          ],
        },
        { key: "slab", label: "Slab", colors: [{ key: "black", label: "Black" }] },
      ],
    },
  };
  const noImages = {
    ...catalogOffer,
    choice: {
      label: "Sample door",
      styles: [
        { key: "shaker", label: "Shaker", colors: [{ key: "tidal", label: "Tidal" }, { key: "white", label: "White" }] },
        { key: "slab", label: "Slab", colors: [{ key: "black", label: "Black" }] },
      ],
    },
  };
  const conditional = { ...catalogOffer, label: "Measure Together", priceCents: 27000, linkPriceCents: 2000 };

  const group = (root: HTMLElement, name: "styles" | "colors") =>
    root.querySelector(`[data-fv-checkout-${name}]`) as HTMLElement;
  const tile = (root: HTMLElement, name: "styles" | "colors", key: string) =>
    group(root, name).querySelector(`[data-fv-checkout-tile="${key}"]`) as HTMLButtonElement;
  const keys = (root: HTMLElement, name: "styles" | "colors") =>
    [...group(root, name).querySelectorAll("[data-fv-checkout-tile]")].map((t) => t.getAttribute("data-fv-checkout-tile"));
  const checked = (root: HTMLElement, name: "styles" | "colors") =>
    group(root, name).querySelector('[aria-checked="true"]')?.getAttribute("data-fv-checkout-tile") ?? null;
  const tileImg = (root: HTMLElement, name: "styles" | "colors", key: string) =>
    tile(root, name, key).querySelector("img") as HTMLImageElement | null;
  const choose = (root: HTMLElement, name: "styles" | "colors", key: string) =>
    act(() => {
      tile(root, name, key).click();
    });
  const key = (target: HTMLElement, k: string) =>
    act(() => {
      target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
    });
  const toStyle = async (m: ReturnType<typeof mount>) => {
    await m.fill();
    await m.next("style");
  };
  const toColor = async (m: ReturnType<typeof mount>, style?: string) => {
    await toStyle(m);
    if (style) await choose(m.root, "styles", style);
    await m.next("color");
  };
  /** Style and colour chosen, on the offer step. */
  const toOffer = async (m: ReturnType<typeof mount>, style: string, color: string) => {
    await toColor(m, style);
    await choose(m.root, "colors", color);
    await m.next("offer");
  };

  it("walks four steps: contact, style, color, offer", async () => {
    const m = mount({ offers: [conditional] });
    await until(() => m.root.querySelector("[data-fv-checkout]") !== null);
    expect(header(m)).toEqual({ title: "Order your sample door", progress: "Step 1 of 4", filled: 1 });
    expect(m.root.querySelectorAll(".fvc-bar span")).toHaveLength(4);
    await m.fill();
    await m.next("style");
    expect(header(m)).toEqual({ title: "Pick a door style", progress: "Step 2 of 4", filled: 2 });
    expect(m.root.querySelector("[data-fv-checkout-eyebrow], .fvc-eyebrow")).toBeNull();
    expect(m.root.textContent).not.toContain("Measure Together");
    // No large preview image any more: only the tiles.
    expect(m.root.querySelector("[data-fv-checkout-hero]")).toBeNull();
    expect(group(m.root, "colors")).toBeNull();
    await m.next("color");
    expect(header(m)).toEqual({ title: "Pick a color", progress: "Step 3 of 4", filled: 3 });
    expect(group(m.root, "styles")).toBeNull();
    await choose(m.root, "colors", "tidal");
    await m.next("offer");
    expect(header(m)).toEqual({ title: "Make a selection", progress: "Step 4 of 4", filled: 4 });
    // "How would you like to order?" right under the header: no summary card, no Edit.
    expect(m.root.querySelector("[data-fv-checkout-summary]")).toBeNull();
    expect(m.root.querySelector("[data-fv-checkout-edit]")).toBeNull();
    const body = m.root.querySelector("#fv-checkout-offer")!;
    expect(body.firstElementChild!.getAttribute("role")).toBe("radiogroup");
    expect(body.firstElementChild!.firstElementChild!.textContent).toBe(CHECKOUT_MESSAGES.howToOrder);
    expect(m.text("[data-fv-checkout-save]")).toBe("Save $250");
    await m.back();
    expect(m.step()).toBe("color");
    await m.back();
    expect(m.step()).toBe("style");
    await m.back();
    expect(m.step()).toBe("contact");
  });

  it("the style step is a grid of style tiles, with no selection line", async () => {
    const m = mount({ offers: [catalogOffer] });
    await toStyle(m);
    expect(group(m.root, "styles").getAttribute("role")).toBe("radiogroup");
    expect(group(m.root, "styles").getAttribute("aria-label")).toBe("Door style");
    expect(keys(m.root, "styles")).toEqual(["shaker", "raised", "slab"]);
    // The first style is chosen from the start.
    expect(checked(m.root, "styles")).toBe("shaker");
    expect(m.root.querySelector("[data-fv-checkout-selected]")).toBeNull();
    expect(m.root.textContent).not.toContain("Selected:");
    expect(tileImg(m.root, "styles", "raised")!.src).toBe(img("raised"));
    expect(tile(m.root, "styles", "raised").textContent).toBe("Raised");
    // The selected tile carries the check badge; the others do not.
    expect(tile(m.root, "styles", "shaker").querySelector(".fvc-tick")).not.toBeNull();
    expect(tile(m.root, "styles", "raised").querySelector(".fvc-tick")).toBeNull();
    await choose(m.root, "styles", "raised");
    expect(checked(m.root, "styles")).toBe("raised");
    expect(m.root.textContent).not.toContain("Selected:");
    expect(tile(m.root, "styles", "raised").querySelector(".fvc-tick")).not.toBeNull();
  });

  it("the color step shows only the chosen style's colors, the door in that color first", async () => {
    const m = mount({ offers: [catalogOffer] });
    await toColor(m, "raised");
    expect(group(m.root, "colors").getAttribute("role")).toBe("radiogroup");
    expect(group(m.root, "colors").getAttribute("aria-label")).toBe("Color");
    expect(keys(m.root, "colors")).toEqual(["white", "pewter"]);
    // No colour chosen for the visitor.
    expect(checked(m.root, "colors")).toBeNull();
    // The door in that colour, else its swatch.
    expect(tileImg(m.root, "colors", "pewter")!.src).toBe(img("raised-pewter"));
    expect(tileImg(m.root, "colors", "white")!.src).toBe(img("swatch-white"));
    await choose(m.root, "colors", "pewter");
    // No "<style> · <color>" line and no "Change style" link: Back goes to the style step.
    expect(m.root.querySelector("[data-fv-checkout-selected]")).toBeNull();
    expect(m.root.querySelector("[data-fv-checkout-change-style]")).toBeNull();
    expect(m.root.textContent).not.toContain("Raised · Pewter");
    expect(m.root.textContent).not.toContain("Change style");

    await m.back();
    await choose(m.root, "styles", "shaker");
    await m.next("color");
    expect(keys(m.root, "colors")).toEqual(["tidal", "pewter", "white"]);
    // Neither an image nor a swatch: a neutral block, no image.
    expect(tileImg(m.root, "colors", "white")).toBeNull();
    expect(tile(m.root, "colors", "white").querySelector(".fvc-sw")).not.toBeNull();
  });

  it("changing the style (Back) keeps the color when the new style has it, takes a style's only color, else clears it", async () => {
    const m = mount({ offers: [catalogOffer] });
    await toColor(m, "shaker");
    await choose(m.root, "colors", "pewter");
    await m.back();
    expect(m.step()).toBe("style");
    expect(document.activeElement).toBe(m.root.querySelector("[data-fv-checkout-title]"));
    await choose(m.root, "styles", "raised");
    await m.next("color");
    expect(checked(m.root, "colors")).toBe("pewter");

    await m.back();
    await choose(m.root, "styles", "slab");
    await m.next("color");
    expect(keys(m.root, "colors")).toEqual(["black"]);
    expect(checked(m.root, "colors")).toBe("black");

    await m.back();
    await choose(m.root, "styles", "shaker");
    await m.next("color");
    expect(checked(m.root, "colors")).toBeNull();
  });

  it("Continue on the color step needs a color, then the order carries the style and color keys", async () => {
    const m = mount({ offers: [catalogOffer] });
    await toColor(m, "raised");
    await act(() => {
      m.continueButton().click();
    });
    await until(() => m.root.textContent!.includes("Choose a color."));
    expect(m.step()).toBe("color");
    await choose(m.root, "colors", "pewter");
    expect(m.root.textContent).not.toContain("Choose a color.");
    await m.next("offer");
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body)).toMatchObject({
      offer: "sample_door",
      choice: { style: "raised", color: "pewter" },
      formLinkId: LINK_ID,
    });
  });

  it("an offer with no images shows label tiles for styles and neutral blocks for colors", async () => {
    const m = mount({ offers: [noImages] });
    await toStyle(m);
    expect(m.root.querySelectorAll("img")).toHaveLength(0);
    expect(tile(m.root, "styles", "slab").querySelector(".fvc-img")).toBeNull();
    expect(tile(m.root, "styles", "slab").textContent).toBe("Slab");
    await m.next("color");
    expect(m.root.querySelectorAll("img")).toHaveLength(0);
    expect(tile(m.root, "colors", "tidal").querySelector(".fvc-sw")).not.toBeNull();
    await choose(m.root, "colors", "tidal");
    await m.next("offer");
  });

  it("a broken color image falls back to the swatch, then to the neutral block", async () => {
    const m = mount({ offers: [catalogOffer] });
    await toColor(m, "shaker");
    await act(() => {
      tileImg(m.root, "colors", "pewter")!.dispatchEvent(new Event("error"));
    });
    expect(tileImg(m.root, "colors", "pewter")!.src).toBe(img("swatch-pewter"));
    await act(() => {
      tileImg(m.root, "colors", "pewter")!.dispatchEvent(new Event("error"));
    });
    expect(tileImg(m.root, "colors", "pewter")).toBeNull();
    expect(tile(m.root, "colors", "pewter").textContent).toBe("Pewter");
  });

  it("each grid is a keyboard radio group: one tab stop, arrows move and select, Home and End", async () => {
    const m = mount({ offers: [catalogOffer] });
    await toStyle(m);
    const tabStops = (name: "styles" | "colors") =>
      [...group(m.root, name).querySelectorAll<HTMLElement>('[role="radio"]')].filter((t) => t.tabIndex === 0);
    expect(tabStops("styles").map((t) => t.getAttribute("data-fv-checkout-tile"))).toEqual(["shaker"]);

    await key(tile(m.root, "styles", "shaker"), "ArrowRight");
    expect(checked(m.root, "styles")).toBe("raised");
    expect(document.activeElement).toBe(tile(m.root, "styles", "raised"));
    await key(tile(m.root, "styles", "raised"), "End");
    expect(checked(m.root, "styles")).toBe("slab");
    await key(tile(m.root, "styles", "slab"), "ArrowRight"); // wraps
    expect(checked(m.root, "styles")).toBe("shaker");
    await key(tile(m.root, "styles", "shaker"), "ArrowLeft");
    expect(checked(m.root, "styles")).toBe("slab");
    await key(tile(m.root, "styles", "slab"), "Home");
    expect(checked(m.root, "styles")).toBe("shaker");

    await m.next("color");
    // No colour chosen: the first colour is the tab stop.
    expect(tabStops("colors").map((t) => t.getAttribute("data-fv-checkout-tile"))).toEqual(["tidal"]);
    await key(tile(m.root, "colors", "tidal"), "ArrowDown");
    expect(checked(m.root, "colors")).toBe("pewter");
    expect(document.activeElement).toBe(tile(m.root, "colors", "pewter"));
    expect(tabStops("colors").map((t) => t.getAttribute("data-fv-checkout-tile"))).toEqual(["pewter"]);
  });

  it("Back keeps the pick", async () => {
    const m = mount({ offers: [catalogOffer] });
    await toOffer(m, "raised", "white");
    await m.back();
    expect(checked(m.root, "colors")).toBe("white");
    await m.back();
    expect(checked(m.root, "styles")).toBe("raised");
  });

  it("a refused choice returns to the style step, a refused color to the color step, the pick kept", async () => {
    for (const [field, to] of [
      ["choice", "style"],
      ["choice.style", "style"],
      ["choice.color", "color"],
    ] as const) {
      const m = mount({
        offers: [catalogOffer],
        checkout: (n) =>
          n === 1
            ? Response.json({ code: "invalid_request", field }, { status: 400 })
            : Response.json({ url: "https://shop.example.com/pay/5" }),
      });
      await toOffer(m, "shaker", "pewter");
      await m.submit();
      await until(() => m.step() === to && m.root.textContent!.includes(CHECKOUT_MESSAGES.checkDetails));
      if (to === "style") {
        expect(checked(m.root, "styles")).toBe("shaker");
        await m.next("color");
      }
      expect(checked(m.root, "colors")).toBe("pewter");
      await choose(m.root, "colors", "tidal");
      await m.next("offer");
      await m.submit();
      await until(() => m.navigate.mock.calls.length > 0);
      expect(JSON.parse(m.calls("/api/sc/")[1]!.body).choice).toEqual({ style: "shaker", color: "tidal" });
      render(null, m.root);
    }
  });

  it("the record-a-video link stores the pick as the `_shopChoice` marker, as keys", async () => {
    const m = mount({
      embed: { type: "checkout", config: { offerKey: "sample_door" } },
      offers: [{ ...catalogOffer, priceCents: 22000, linkPriceCents: 2000 }],
    });
    await toOffer(m, "shaker", "pewter");
    await act(() => {
      (m.root.querySelector("[data-fv-checkout-cta]") as HTMLButtonElement).click();
    });
    await until(() => m.root.querySelector("[data-fv-checkout-sent]") !== null);
    expect(JSON.parse(m.calls("/api/fl")[0]!.body).preData).toMatchObject({
      _shopOffer: "sample_door",
      _shopChoice: { style: "shaker", color: "pewter" },
    });
    // The sent state's full-price button resends the same pick.
    await act(() => {
      (m.root.querySelector("[data-fv-checkout-buy-now]") as HTMLButtonElement).click();
    });
    await until(() => m.navigate.mock.calls.length > 0);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body).choice).toEqual({ style: "shaker", color: "pewter" });
  });

  it("a non-conditional offer shows its price line on the offer step", async () => {
    const m = mount({ offers: [{ ...catalogOffer, priceCents: 2000 }] });
    await toOffer(m, "slab", "black");
    expect(header(m)).toEqual({ title: "Review your order", progress: "Step 4 of 4", filled: 4 });
    expect(m.text("[data-fv-checkout-price]")).toBe("$20");
  });

  it("a fixed sample (one style, one color) asks nothing: contact, then the offer step shows what is ordered", async () => {
    const fixed = {
      key: "sample_door",
      ctaLabel: "Get both for $10",
      priceCents: 2000,
      linkPriceCents: 1000,
      choice: {
        label: "Door style",
        styles: [
          {
            key: "shaker",
            label: "Shaker",
            imageUrl: img("shaker"),
            colors: [{ key: "baja_ecos", label: "Baja", imageUrl: img("shaker-baja") }],
          },
        ],
      },
    };
    const m = mount({ offers: [fixed] });
    await until(() => m.root.querySelector("[data-fv-checkout]") !== null);
    expect(header(m).progress).toBe("Step 1 of 2");
    await m.fill();
    await m.next("offer");
    expect(header(m)).toEqual({ title: "Make a selection", progress: "Step 2 of 2", filled: 2 });
    expect(m.text("[data-fv-checkout-item-name]")).toBe("Shaker");
    expect(m.text("[data-fv-checkout-item-detail]")).toBe("Baja");
    expect((m.root.querySelector("[data-fv-checkout-item] img") as HTMLImageElement).src).toBe(img("shaker-baja"));
    await m.back();
    expect(m.step()).toBe("contact");
    await m.next("offer");
    await act(() => {
      (m.root.querySelector('[data-fv-checkout-option="buy"] input') as HTMLInputElement).click();
    });
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body).choice).toEqual({ style: "shaker", color: "baja_ecos" });
  });

  const fixedOffer = (color: { key: string; label: string; imageUrl?: string }, extra: Record<string, unknown> = {}) => ({
    key: "sample_door",
    ctaLabel: "Order my sample door",
    priceCents: 2000,
    choice: { label: "Door style", styles: [{ key: "shaker", label: "Shaker", imageUrl: img("shaker"), colors: [color] }] },
    ...extra,
  });

  it("a named fixed sample leads with the offer's name, then what it is made as, then its pitch", async () => {
    const pitch = "A Baja Shaker sample door plus a color swatch, to see the finish in your own kitchen.";
    const m = mount({
      offers: [
        fixedOffer(
          { key: "baja_ecos", label: "Baja ECOS", imageUrl: img("shaker-baja") },
          { label: "Sample door + color swatch", pitch },
        ),
      ],
    });
    await m.fill();
    await m.next("offer");
    expect(m.text("[data-fv-checkout-item-name]")).toBe("Sample door + color swatch");
    expect(m.text("[data-fv-checkout-item-detail]")).toBe("Shaker, Baja ECOS");
    expect(m.text("[data-fv-checkout-item-note]")).toBe(pitch);
    expect((m.root.querySelector("[data-fv-checkout-item] img") as HTMLImageElement).src).toBe(img("shaker-baja"));
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body).choice).toEqual({ style: "shaker", color: "baja_ecos" });
  });

  it("a named offer that asks only the color keeps the style as the item, with no pitch", async () => {
    const m = mount({
      offers: [
        {
          ...fixedOffer({ key: "baja_ecos", label: "Baja" }, { label: "Sample door", pitch: "Free shipping" }),
          choice: {
            label: "Door style",
            styles: [
              {
                key: "shaker",
                label: "Shaker",
                colors: [
                  { key: "baja_ecos", label: "Baja" },
                  { key: "sage", label: "Sage" },
                ],
              },
            ],
          },
        },
      ],
    });
    await m.fill();
    await m.next("color");
    await act(() => {
      (m.root.querySelector('[data-fv-checkout-tile="sage"]') as HTMLButtonElement).click();
    });
    await m.next("offer");
    expect(m.text("[data-fv-checkout-item-name]")).toBe("Shaker");
    expect(m.text("[data-fv-checkout-item-detail]")).toBe("Sage");
    expect(m.root.querySelector("[data-fv-checkout-item-note]")).toBeNull();
  });

  it("a refused fixed pick reads the offer again, sends nothing meanwhile, and orders its current answer", async () => {
    let release = () => {};
    const reread = new Promise<void>((resolve) => {
      release = resolve;
    });
    const m = mount({
      offers: (n) =>
        n === 1
          ? [fixedOffer({ key: "baja_ecos", label: "Baja" })]
          : reread.then(() => [fixedOffer({ key: "sage", label: "Sage" })]),
      checkout: (n) =>
        n === 1
          ? Response.json({ code: "invalid_request", field: "choice.color" }, { status: 400 })
          : Response.json({ url: "https://shop.example.com/pay/6" }),
    });
    await m.fill();
    await m.next("offer");
    expect(m.text("[data-fv-checkout-item-detail]")).toBe("Baja");
    await m.submit();
    await until(() => m.step() === "offer" && m.root.textContent!.includes(CHECKOUT_MESSAGES.checkDetails));
    // While the offer is read again the stale pick cannot be sent.
    expect((m.root.querySelector("[data-fv-checkout-cta]") as HTMLButtonElement).disabled).toBe(true);
    release();
    await until(() => m.text("[data-fv-checkout-item-detail]") === "Sage");
    expect((m.root.querySelector("[data-fv-checkout-cta]") as HTMLButtonElement).disabled).toBe(false);
    expect(m.calls("/api/so/")).toHaveLength(2);
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(JSON.parse(m.calls("/api/sc/")[1]!.body).choice).toEqual({ style: "shaker", color: "sage" });
  });

  it("a refused fixed pick whose offer now has several styles asks the style", async () => {
    const m = mount({
      offers: (n) => (n === 1 ? [fixedOffer({ key: "baja_ecos", label: "Baja" })] : [catalogOffer]),
      checkout: (n) =>
        n === 1
          ? Response.json({ code: "invalid_request", field: "choice" }, { status: 400 })
          : Response.json({ url: "https://shop.example.com/pay/7" }),
    });
    await m.fill();
    await m.next("offer");
    await m.submit();
    await until(() => m.step() === "style");
    expect(header(m).progress).toBe("Step 2 of 4");
    expect(m.calls("/api/sc/")).toHaveLength(1);
  });

  it("new terms that come with a choice to make ask it before anything is sent", async () => {
    const terms = (version: string) => ({ label: "Terms", url: "https://shop.example.com/terms", version });
    const m = mount({
      offers: (n) =>
        n === 1
          ? [fixedOffer({ key: "baja_ecos", label: "Baja" }, { terms: terms("v1") })]
          : [{ ...catalogOffer, priceCents: 2000, terms: terms("v2") }],
      checkout: () => Response.json({ code: "terms_required" }, { status: 400 }),
    });
    await m.fill();
    await m.next("offer");
    await act(() => {
      (m.root.querySelector("[data-fv-checkout-terms] input") as HTMLInputElement).click();
    });
    await m.submit();
    await until(() => m.step() === "style");
    expect(m.root.textContent).toContain(CHECKOUT_MESSAGES.offerChanged);
    expect(m.calls("/api/sc/")).toHaveLength(1);
  });

  it("a visitor on Color is sent back to a Style step the refreshed offer adds", async () => {
    const terms = (version: string) => ({ label: "Terms", url: "https://shop.example.com/terms", version });
    const oneStyle = { ...catalogOffer, choice: { ...catalogOffer.choice, styles: [catalogOffer.choice.styles[0]!] } };
    let release = () => {};
    const reread = new Promise<void>((resolve) => {
      release = resolve;
    });
    const m = mount({
      offers: (n) =>
        n === 1
          ? [{ ...oneStyle, terms: terms("v1") }]
          : reread.then(() => [{ ...catalogOffer, choice: { ...catalogOffer.choice, styles: catalogOffer.choice.styles.slice(1) }, terms: terms("v2") }]),
      checkout: () => Response.json({ code: "terms_required" }, { status: 400 }),
    });
    await m.fill();
    await m.next("color");
    await choose(m.root, "colors", "pewter");
    await m.next("offer");
    await act(() => {
      (m.root.querySelector("[data-fv-checkout-terms] input") as HTMLInputElement).click();
    });
    await m.submit();
    await until(() => m.root.textContent!.includes(CHECKOUT_MESSAGES.termsChanged));
    await m.back();
    expect(m.step()).toBe("color");
    release();
    await until(() => m.step() === "style");
    expect(m.root.textContent).toContain(CHECKOUT_MESSAGES.offerChanged);
    expect(m.calls("/api/sc/")).toHaveLength(1);
  });

  it("a visitor who went Back while the offer is read again is not moved", async () => {
    let release = () => {};
    const reread = new Promise<void>((resolve) => {
      release = resolve;
    });
    const m = mount({
      offers: (n) => (n === 1 ? [fixedOffer({ key: "baja_ecos", label: "Baja" })] : reread.then(() => [catalogOffer])),
      checkout: () => Response.json({ code: "invalid_request", field: "choice" }, { status: 400 }),
    });
    await m.fill();
    await m.next("offer");
    await m.submit();
    await until(() => m.step() === "offer" && m.root.textContent!.includes(CHECKOUT_MESSAGES.checkDetails));
    await m.back();
    expect(m.step()).toBe("contact");
    release();
    await until(() => header(m).progress === "Step 1 of 4");
    expect(m.step()).toBe("contact");
  });

  it("a fixed sample's video link stores its pick as the `_shopChoice` marker", async () => {
    const m = mount({
      embed: { type: "checkout", config: { offerKey: "sample_door" } },
      offers: [fixedOffer({ key: "baja_ecos", label: "Baja" }, { priceCents: 2000, linkPriceCents: 1000 })],
    });
    await m.fill();
    await m.next("offer");
    await act(() => {
      (m.root.querySelector("[data-fv-checkout-cta]") as HTMLButtonElement).click();
    });
    await until(() => m.root.querySelector("[data-fv-checkout-sent]") !== null);
    expect(JSON.parse(m.calls("/api/fl")[0]!.body).preData).toMatchObject({
      _shopOffer: "sample_door",
      _shopChoice: { style: "shaker", color: "baja_ecos" },
    });
  });

  it("styles that each come in one color ask the style only, and the offer step names the color", async () => {
    const m = mount({ offers: [{ ...noImages, choice: { ...noImages.choice, styles: [noImages.choice.styles[1]!, { key: "flat", label: "Flat", colors: [{ key: "oak", label: "Oak" }] }] } }] });
    await m.fill();
    expect(header(m).progress).toBe("Step 1 of 3");
    await m.next("style");
    await choose(m.root, "styles", "flat");
    await m.next("offer");
    expect(m.text("[data-fv-checkout-item-name]")).toBe("Flat");
    expect(m.text("[data-fv-checkout-item-detail]")).toBe("Oak");
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body).choice).toEqual({ style: "flat", color: "oak" });
  });

  it("one style in several colors asks the color only; a style picks its only color itself", async () => {
    const oneStyle = { ...catalogOffer, choice: { ...catalogOffer.choice, styles: [catalogOffer.choice.styles[0]!] } };
    const m = mount({ offers: [oneStyle] });
    await m.fill();
    expect(header(m).progress).toBe("Step 1 of 3");
    await m.next("color");
    expect(keys(m.root, "colors")).toEqual(["tidal", "pewter", "white"]);
    expect(checked(m.root, "colors")).toBeNull();
    await choose(m.root, "colors", "pewter");
    await m.next("offer");
    // The style was never asked: the offer step names it with the chosen color.
    expect(m.text("[data-fv-checkout-item-name]")).toBe("Shaker");
    expect(m.text("[data-fv-checkout-item-detail]")).toBe("Pewter");
  });

  it("an offer without a choice has two steps", async () => {
    const m = mount({ offers: [{ key: "sample_door", ctaLabel: "Order my sample door", priceCents: 2000 }] });
    await m.fill();
    expect(header(m).progress).toBe("Step 1 of 2");
    expect(m.root.querySelectorAll(".fvc-bar span")).toHaveLength(2);
    await m.next("offer");
    expect(header(m)).toEqual({ title: "Review your order", progress: "Step 2 of 2", filled: 2 });
    await m.back();
    expect(m.step()).toBe("contact");
    await m.next("offer");
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body)).not.toHaveProperty("choice");
  });
});

describe("catalog pick rules", () => {
  const choice = {
    label: "Sample door",
    styles: [
      { key: "a", label: "A", colors: [{ key: "x", label: "X" }, { key: "y", label: "Y" }] },
      { key: "b", label: "B", colors: [{ key: "y", label: "Y" }, { key: "z", label: "Z" }] },
    ],
  };

  it("keeps a colour the new style is made in, else clears it", () => {
    expect(pickForStyle(choice, { style: "a", color: "y" }, "b")).toEqual({ style: "b", color: "y" });
    expect(pickForStyle(choice, { style: "a", color: "x" }, "b")).toEqual({ style: "b", color: "" });
    expect(pickForStyle(choice, { style: "a", color: "" }, "b")).toEqual({ style: "b", color: "" });
    expect(pickForStyle(choice, { style: "a", color: "x" }, "nope")).toEqual({ style: "a", color: "x" });
  });

  it("a style made in one colour takes it; an offer with one of each asks neither step", () => {
    const fixed = { label: "Door style", styles: [{ key: "s", label: "S", colors: [{ key: "c", label: "C" }] }] };
    expect(settlePick(fixed, { style: "", color: "" })).toEqual({ style: "s", color: "c" });
    expect(catalogSteps(fixed)).toEqual({ style: false, color: false });
    expect(catalogSteps(choice)).toEqual({ style: true, color: true });
    const single = { label: "Door style", styles: [{ key: "a", label: "A", colors: [{ key: "x", label: "X" }] }, choice.styles[1]!] };
    expect(pickForStyle(single, { style: "b", color: "z" }, "a")).toEqual({ style: "a", color: "x" });
    expect(catalogSteps(single)).toEqual({ style: true, color: true });
  });

  it("settles a pick the offer no longer lists, and says what is missing on which step", () => {
    expect(settlePick(choice, { style: "", color: "" })).toEqual({ style: "a", color: "" });
    expect(settlePick(choice, { style: "gone", color: "x" })).toEqual({ style: "a", color: "x" });
    expect(settlePick(choice, { style: "b", color: "x" })).toEqual({ style: "b", color: "" });
    expect(catalogPickIssue(choice, { style: "", color: "" })).toEqual({ step: "style", message: "Choose a style." });
    expect(catalogPickIssue(choice, { style: "a", color: "" })).toEqual({ step: "color", message: "Choose a color." });
    expect(catalogPickIssue(choice, { style: "a", color: "z" })).toEqual({ step: "color", message: "Choose a color." });
    expect(catalogPickIssue(choice, { style: "b", color: "z" })).toBeNull();
  });
});

describe("customer analytics (ad funnel)", () => {
  const TOKEN = "phc_ws";
  const target = (consentDefault = { analytics: true, ads: true }) => ({
    projectToken: TOKEN,
    host: "https://h.formvue.test",
    consentDefault,
    workspace: "t_ws1",
  });
  const events = (m: ReturnType<typeof mount>) => m.calls("/i/v0/e/").map((c) => JSON.parse(c.body));

  afterEach(() => {
    window.history.replaceState(null, "", "/");
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.cookie = "_fbc=; max-age=0";
  });

  it("sends checkout_started at the first interaction, the journey on /api/sc, then checkout_redirected", async () => {
    window.history.replaceState(null, "", "/sample-door?utm_source=meta&utm_content=120210000000002&fbclid=IwAR0abc&email=x");
    document.cookie = "_fbc=fb.1.1700000000.IwAR0abc";
    const m = mount({ analytics: target() });
    await until(() => m.root.querySelector("[data-fv-checkout]") !== null);
    // Shown is not started.
    expect(m.calls("/i/v0/e/")).toHaveLength(0);
    await m.toOffer("Slab – Black");
    await until(() => m.calls("/i/v0/e/").length === 1);
    const [started] = events(m);
    expect(started).toMatchObject({
      api_key: TOKEN,
      event: "checkout_started",
      properties: { workspace: "t_ws1", surface: "embed_checkout", offer_key: "sample_door", utm_source: "meta" },
    });
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    const body = JSON.parse(m.calls("/api/sc/")[0]!.body);
    expect(body.journey).toEqual({
      journeyId: started.properties.journey_id,
      anonymousId: started.distinct_id,
      consent: {
        analytics: { state: "granted", source: "workspace_default" },
        ads: { state: "granted", source: "workspace_default" },
      },
      utm: { utm_source: "meta", utm_content: "120210000000002" },
      clickIds: { fbclid: "IwAR0abc", fbc: "fb.1.1700000000.IwAR0abc" },
      landingPage: expect.stringMatching(/\/sample-door$/),
    });
    const all = events(m);
    expect(all.map((e) => e.event)).toEqual(["checkout_started", "checkout_redirected"]);
    expect(all[1].properties).toMatchObject({ offer_key: "sample_door", journey_id: started.properties.journey_id });
    // checkout_redirected leaves before the redirect; no server event from the browser.
    const fetchMock = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock;
    const redirectedCall = fetchMock.calls.findIndex(
      ([, init]) => typeof init?.body === "string" && init.body.includes('"checkout_redirected"'),
    );
    expect(fetchMock.invocationCallOrder[redirectedCall]!).toBeLessThan(m.navigate.mock.invocationCallOrder[0]!);
    expect(JSON.stringify(all)).not.toContain("jane@example.com");
    expect(JSON.stringify(all)).not.toContain("IwAR0abc");
  });

  it("without analytics consent: no events, no anonymous id, the denial in the journey", async () => {
    const m = mount({ analytics: target({ analytics: false, ads: false }) });
    await m.toOffer("Slab – Black");
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.calls("/i/v0/e/")).toHaveLength(0);
    const { journey } = JSON.parse(m.calls("/api/sc/")[0]!.body);
    expect(journey).not.toHaveProperty("anonymousId");
    expect(journey).not.toHaveProperty("clickIds");
    expect(journey.consent).toEqual({
      analytics: { state: "denied", source: "workspace_default" },
      ads: { state: "denied", source: "workspace_default" },
    });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("analytics null: no analytics request and no journey", async () => {
    const m = mount({ analytics: null });
    await m.toOffer("Slab – Black");
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.calls("/i/v0/e/")).toHaveLength(0);
    expect(JSON.parse(m.calls("/api/fl")[0]!.body)).not.toHaveProperty("journey");
    expect(JSON.parse(m.calls("/api/sc/")[0]!.body)).not.toHaveProperty("journey");
  });

  it("the form link request (/api/fl) carries the same journey as the order", async () => {
    window.history.replaceState(null, "", "/sample-door?utm_source=meta");
    const m = mount({ analytics: target() });
    await m.toOffer("Slab – Black");
    await until(() => m.calls("/i/v0/e/").length === 1);
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    const fl = JSON.parse(m.calls("/api/fl")[0]!.body);
    const sc = JSON.parse(m.calls("/api/sc/")[0]!.body);
    expect(fl.journey).toEqual(sc.journey);
    expect(fl.journey).toMatchObject({
      journeyId: expect.any(String),
      anonymousId: expect.any(String),
      consent: { analytics: { state: "granted", source: "workspace_default" } },
      utm: { utm_source: "meta" },
      landingPage: expect.stringMatching(/\/sample-door$/),
    });
    expect(events(m).map((e) => e.event)).toEqual(["checkout_started", "checkout_redirected"]);
  });

  it("a failing analytics endpoint does not block checkout", async () => {
    const m = mount({
      analytics: target(),
      ingest: async () => {
        throw new TypeError("blocked by an ad blocker");
      },
    });
    await m.toOffer("Slab – Black");
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.navigate).toHaveBeenCalledWith("https://shop.example.com/pay/1");
    expect(m.calls("/i/v0/e/").length).toBeGreaterThan(0);
  });

  it("a hanging analytics endpoint does not hold the redirect", async () => {
    const m = mount({ analytics: target(), ingest: () => new Promise<Response>(() => {}) });
    await m.toOffer("Slab – Black");
    await m.submit();
    await until(() => m.navigate.mock.calls.length > 0);
    expect(m.navigate).toHaveBeenCalledWith("https://shop.example.com/pay/1");
  });
});
