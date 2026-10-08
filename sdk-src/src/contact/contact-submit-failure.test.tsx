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
import type { FormEmbedConfig } from "../shared/types.js";

// A failed submit (network error, 5xx) must return the visitor to the form
// they filled in, not to an empty one, and an old error must not stay beside
// a new attempt's verification prompt. Real network path: the embed config
// and the form-link request go through the stubbed `fetch`.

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

const EMBED = {
  id: "e1",
  name: "Embed",
  formId: "f1",
  minimumAddressResolution: "street",
  screens: [
    { id: "s1", config: { type: "question", field: { name: "name", type: "text", label: "Name", width: "full", required: true } } },
    { id: "s2", config: { type: "question", field: { name: "phone", type: "phone", label: "Phone", width: "full", required: true } } },
    { id: "s3", config: { type: "question", field: { name: "address", type: "address", label: "Address", width: "full", required: true } } },
  ],
} as unknown as FormEmbedConfig;

function lob(deliverability: string) {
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
    },
  };
}

/** Routes the embed config, address search, USPS checks (in order) and form-link creates (in order). */
function stubFetch(av: string[], formLink: number[]) {
  const calls = { av: 0, fl: 0, flBodies: [] as unknown[] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : null;
      const url = request ? request.url : String(input);
      if (url.includes("/api/fs/")) return Response.json(EMBED);
      if (url.includes("/api/ga")) {
        // "72 Wash…" is another building, so its USPS check is a new one.
        const number = decodeURIComponent(url).includes("q=72") ? "72" : "70";
        const line1 = `${number} Washington Street`;
        return Response.json({
          suggestions: [{ ...suggestion, line1, components: { ...components, primary_line: line1 } }],
        });
      }
      if (url.includes("/api/av")) {
        const answer = av[Math.min(calls.av++, av.length - 1)]!;
        return Response.json({ result: lob(answer) });
      }
      if (url.includes("/api/fl")) {
        calls.flBodies.push(JSON.parse(request ? await request.text() : String(init?.body)));
        const status = formLink[Math.min(calls.fl++, formLink.length - 1)]!;
        // A real request takes a moment: long enough for the submitting
        // screen to render, which is what used to unmount the form.
        await new Promise((resolve) => setTimeout(resolve, 50));
        return status >= 400
          ? Response.json({ message: "boom" }, { status })
          : Response.json({ id: "link_1", phoneNumber: "+14155550132" }, { status });
      }
      return new Response(null, { status: 204 });
    }),
  );
  return calls;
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

async function mount() {
  const cfg = resolveContactConfig({ formId: "f1", id: "e1" });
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
  const pickAddress = async (text: string) => {
    await type(field("address"), text);
    await until(() => root.querySelector('[role="option"]') !== null);
    await act(() => {
      (root.querySelector('[role="option"]') as HTMLElement).click();
    });
  };
  const submit = async () => {
    await act(() => {
      (root.querySelector("form") as HTMLFormElement).requestSubmit();
    });
    await settle();
  };
  await type(field("name"), "Jane");
  await type(field("phone"), "(415) 555-0132");
  await pickAddress("70 Wash");
  return { root, field, pickAddress, submit };
}

describe("a failed submit", () => {
  it("returns to the same form with every answer intact", async () => {
    const calls = stubFetch(["deliverable"], [500, 201]);
    const { root, field, submit } = await mount();

    await act(() => {
      (root.querySelector("form") as HTMLFormElement).requestSubmit();
    });
    // The submitting screen is up while the request is in flight…
    await until(() => root.textContent?.includes("Sending your secure link") ?? false);
    // …and the request fails.
    await until(() => root.textContent?.includes("Something went wrong") ?? false);
    expect(calls.fl).toBe(1);
    expect(field("name").value).toBe("Jane");
    expect(field("phone").value).toBe("(415) 555-0132");
    expect(field("address").value).toBe("70 Washington Street, Brooklyn, New York 11201, United States");

    // The retry goes out with the same answers, verified once, not twice.
    await submit();
    await until(() => calls.fl === 2);
    expect(calls.av).toBe(1);
    expect((calls.flBodies[1] as { preData: unknown }).preData).toMatchObject({
      name: "Jane",
      address: "70 Washington Street, Brooklyn, New York 11201, United States",
      _addressComponents: components,
      _addressVerification: { address: { status: "verified", deliverability: "deliverable" } },
    });
  });

  it("does not leave its error beside the next attempt's verification prompt", async () => {
    stubFetch(["deliverable", "undeliverable"], [500]);
    const { root, submit, pickAddress } = await mount();

    await submit();
    await until(() => root.textContent?.includes("Something went wrong") ?? false);

    // A new address: the next submit is held by the USPS warning.
    await pickAddress("72 Wash");
    await submit();
    await until(() => root.textContent?.includes("couldn't verify this address") ?? false);
    expect(root.textContent).not.toContain("Something went wrong");
  });

  it("does not leave its error in place of a validation message", async () => {
    stubFetch(["deliverable"], [500]);
    const { root, field, submit } = await mount();

    await submit();
    await until(() => root.textContent?.includes("Something went wrong") ?? false);

    await act(() => {
      field("name").value = "";
      field("name").dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
    });
    await submit();
    expect(root.textContent).toContain("Please complete the highlighted fields above.");
    expect(root.textContent).not.toContain("Something went wrong");
  });
});
