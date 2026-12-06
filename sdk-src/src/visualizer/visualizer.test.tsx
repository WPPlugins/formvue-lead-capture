// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableIframePageLoading":true}}

import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const device = vi.hoisted(() => {
  (globalThis as any).__FORMVUE_API_URL__ = "https://api.formvue.test";
  (globalThis as any).__FORMVUE_SHARE_URL__ = "https://formvue.test";
  return { desktop: true };
});

vi.mock("../shared/detect.js", () => ({ isDesktop: () => device.desktop }));

import { FormVue } from "./index.js";
import { DEFAULT_VISUALIZER_ORIGIN, FALLBACK_TEXT, clearBrandConfigs, clearSession, fetchMediaBlob, freeLook } from "./api.js";
import { visualizerTiming } from "./controllers.js";
import { visualizerNavigation } from "./visualizer-modal.js";

// The visualizer flow end to end through the public SDK: every request goes
// through the stubbed `fetch`, routed by URL.

const SHORT_ID = "VIS12345";
const ORIGIN = "https://visualizer-staging.formvue.com";
const API = `${ORIGIN}/front-center/api`;

const VISUALIZER_EMBED = {
  id: "e-vis",
  name: "Visualizer",
  formId: `f-uuid~${SHORT_ID}`,
  screens: [],
  type: "visualizer",
  config: { brand: "rekast", contactEmbedId: "Q8HY4YEW", visualizerOrigin: ORIGIN },
};

const CONTACT_EMBED = {
  id: "e-contact",
  name: "Contact",
  formId: "f-contact~Q8HY4YEW",
  screens: [
    { id: "s1", config: { type: "question", field: { name: "phone", type: "phone", label: "Phone", width: "full", required: true } } },
  ],
};

interface Routes {
  fi: () => Response | Promise<Response>;
  project: (auth: string | null) => Response | Promise<Response>;
  handoff: () => Response | Promise<Response> | undefined;
  origin: string;
  studioPageUrl: string;
  config: () => Response;
}

const VALUE_PROPS = [
  { icon: "house", text: "Transform your space" },
  { icon: "leaf", text: "Made by Canadians, installed by Canadians" },
  { icon: "clock", text: "A beautiful update without the cost and disruption of a full renovation" },
  { icon: "check", text: "Options to fit your style and budget" },
];

interface Call {
  url: string;
  method: string;
  headers: Headers;
  body: any;
}

let calls: Call[] = [];
let handoffs = 0;
let sessions = 0;

function stubFetch(routes: Partial<Routes> = {}) {
  const fi = routes.fi ?? (() => Response.json({ ok: true, visualizer: { token: "tok" } }));
  const project = routes.project ?? (() => Response.json({ project: { id: "p1", photo: null } }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : null;
      const url = request ? request.url : String(input);
      const method = request ? request.method : init?.method ?? "GET";
      const headers = new Headers(request ? request.headers : init?.headers);
      const rawBody = request ? await request.text() : init?.body;
      const body = rawBody ? JSON.parse(String(rawBody)) : undefined;
      calls.push({ url, method, headers, body });

      if (url.endsWith(`/api/fs/${SHORT_ID}`)) {
        const origin = routes.origin ?? ORIGIN;
        const page = routes.studioPageUrl ? { studioPageUrl: routes.studioPageUrl } : {};
        return Response.json({ ...VISUALIZER_EMBED, config: { ...VISUALIZER_EMBED.config, visualizerOrigin: origin, ...page } });
      }
      if (url.endsWith("/api/fs/Q8HY4YEW")) return Response.json(CONTACT_EMBED);
      if (url.endsWith("/api/fi")) return fi();
      if (url.endsWith("/front-center/api/embed-session")) {
        sessions++;
        return Response.json({ sid: `sid-${sessions}` }, { headers: { "X-FV-Session": `sess-${sessions}` } });
      }
      if (url === `${API}/project`) return project(headers.get("authorization"));
      if (url === `${API}/handoff`) {
        const custom = routes.handoff?.();
        if (custom) return custom;
        handoffs++;
        return Response.json({
          url: `${ORIGIN}/front-center?handoff=g${handoffs}&brand=rekast`,
          expiresAt: Date.now() + 600_000,
        });
      }
      if (url === `${API}/sms`) return Response.json({ ok: true });
      if (url === `${API}/config`) {
        return routes.config?.() ?? Response.json({ capabilities: { render: true, sms: true }, brand: { id: "rekast", valueProps: VALUE_PROPS } });
      }
      if (url === `${API}/media/missing`) return new Response(null, { status: 404 });
      if (url.startsWith(`${API}/media/`)) return new Response(new Blob(["img"], { type: "image/webp" }));
      return new Response(null, { status: 404 });
    }),
  );
}

async function until(check: () => boolean, tries = 150) {
  for (let i = 0; i < tries; i++) {
    if (check()) return;
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  }
  throw new Error("timed out");
}

function shadow(): ShadowRoot | null {
  return document.querySelector("[data-formvue-visualizer-host]")?.shadowRoot ?? null;
}

const q = <T extends Element = HTMLElement>(selector: string) => shadow()?.querySelector<T>(selector) ?? null;

function addTrigger(): HTMLButtonElement {
  const button = document.createElement("button");
  button.setAttribute("data-formvue-visualizer", SHORT_ID);
  button.textContent = "Visualize";
  document.body.appendChild(button);
  return button;
}

async function openFromTrigger(trigger = addTrigger()) {
  await act(() => { trigger.click(); });
  await until(() => !!q("dialog") && !q('[role="status"]')?.textContent?.includes("Opening the visualizer"));
  return trigger;
}

const callsTo = (suffix: string) => calls.filter((c) => c.url.endsWith(suffix));

beforeEach(() => {
  calls = [];
  handoffs = 0;
  sessions = 0;
  device.desktop = true;
  visualizerTiming.pollMs = 2500;
  visualizerTiming.readyTimeoutMs = 20_000;
  visualizerTiming.renderWaitMs = 240_000;
  visualizerTiming.slideMs = 4500;
  visualizerTiming.reducedMotionMinMs = 6000;
  visualizerTiming.configTimeoutMs = 5000;
  visualizerTiming.storyMs = 6000;
  // With iframe page loading disabled, happy-dom fires `error` on every iframe.
  // A browser fires no such event for a cross-origin page. Pass only test errors.
  const dispatch = window.HTMLIFrameElement.prototype.dispatchEvent;
  vi.spyOn(window.HTMLIFrameElement.prototype, "dispatchEvent").mockImplementation(function (this: HTMLIFrameElement, event: Event) {
    if (event.type === "error" && !(event as Event & { fromTest?: boolean }).fromTest) return true;
    return dispatch.call(this, event);
  });
  window.sessionStorage.clear();
  clearSession(`fv-visualizer:${ORIGIN}:rekast:${SHORT_ID}`);
  clearBrandConfigs();
  FormVue.bind();
});

afterEach(async () => {
  await act(() => FormVue.destroy());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("fallback", () => {
  it.each([
    ["bot check failure (403)", () => Response.json({ code: "BOT_CHECK_FAILED" }, { status: 403 }), "bot_check"],
    ["unavailable visualizer (503)", () => Response.json({ code: "VISUALIZER_UNAVAILABLE" }, { status: 503 }), "unavailable"],
    ["network error", () => Promise.reject(new TypeError("Failed to fetch")), "unavailable"],
  ])("shows the warning and the contact form on a %s", async (_label, fi, reason) => {
    stubFetch({ fi });
    await openFromTrigger();
    await until(() => !!q("form"));

    const badge = q("[data-fv-fallback]")!;
    expect(badge.textContent).toBe(FALLBACK_TEXT);
    expect(badge.getAttribute("data-fv-fallback")).toBe(reason);
    expect(callsTo("/api/fs/Q8HY4YEW")).toHaveLength(1);
    expect(callsTo("/embed-session")).toHaveLength(0);
  });

  it("tags the fallback contact submission with the reason", async () => {
    stubFetch({ fi: () => Response.json({}, { status: 403 }) });
    await openFromTrigger();
    await until(() => !!q("form"));

    const input = q<HTMLInputElement>('[data-fv-field="phone"] input')!;
    await act(() => {
      input.value = "4155550132";
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    });
    await act(() => { q<HTMLFormElement>("form")!.requestSubmit(); });
    await until(() => callsTo("/api/fl").length > 0);
    expect(callsTo("/api/fl")[0]!.body.metadata.visualizerFallback).toBe("bot_check");
  });
});

describe("session", () => {
  it("requests a token with an impression and stores the session", async () => {
    stubFetch();
    await openFromTrigger();

    const fi = callsTo("/api/fi");
    expect(fi).toHaveLength(1);
    expect(fi[0]!.body).toMatchObject({ type: "impression", formId: `f-uuid~${SHORT_ID}`, metadata: { fvMode: "visualizer" } });

    const session = callsTo("/embed-session")[0]!;
    expect(session.body).toEqual({ token: "tok" });
    expect(session.headers.get("x-fv-brand")).toBe("rekast");
    expect(window.sessionStorage.getItem(`fv-visualizer:${ORIGIN}:rekast:${SHORT_ID}`)).toContain("sess-1");
  });

  it("reuses the stored session on reopen", async () => {
    stubFetch();
    await openFromTrigger();
    await act(() => FormVue.destroy());
    FormVue.bind();
    await openFromTrigger();

    expect(callsTo("/api/fi")).toHaveLength(1);
    const project = callsTo("/project").find((c) => c.method === "GET")!;
    expect(project.headers.get("authorization")).toBe("Bearer sess-1");
    expect(project.headers.get("x-fv-brand")).toBe("rekast");
  });

  it("starts a new session when the stored one has expired", async () => {
    window.sessionStorage.setItem(
      `fv-visualizer:${ORIGIN}:rekast:${SHORT_ID}`,
      JSON.stringify({ session: "old", sid: "old-sid" }),
    );
    stubFetch({
      project: (auth) =>
        auth === "Bearer old"
          ? Response.json({ message: "Your kitchen session ended.", error: "PROJECT_SESSION_EXPIRED" }, { status: 404 })
          : Response.json({ project: { id: "p1" } }),
    });
    await openFromTrigger();

    expect(callsTo("/api/fi")).toHaveLength(1);
    expect(window.sessionStorage.getItem(`fv-visualizer:${ORIGIN}:rekast:${SHORT_ID}`)).toContain("sess-1");
  });

  it("works when sessionStorage throws", async () => {
    const blocked = () => { throw new DOMException("blocked", "SecurityError"); };
    vi.spyOn(window.sessionStorage, "getItem").mockImplementation(blocked);
    vi.spyOn(window.sessionStorage, "setItem").mockImplementation(blocked);
    vi.spyOn(window.sessionStorage, "removeItem").mockImplementation(blocked);
    stubFetch();

    await openFromTrigger();
    await until(() => !!q("[data-fv-qr]"));
    await act(() => FormVue.destroy());
    FormVue.bind();
    await openFromTrigger();

    // The in-memory copy covers this page view.
    expect(callsTo("/api/fi")).toHaveLength(1);
  });
});

describe("trigger", () => {
  it("opens from a button inserted after bind", async () => {
    stubFetch();
    const late = document.createElement("div");
    late.innerHTML = `<a href="#estimate" data-formvue-visualizer="${SHORT_ID}"><span>Start</span></a>`;
    document.body.appendChild(late);

    await act(() => { late.querySelector("span")!.click(); });
    await until(() => !!q("dialog"));
    expect(q<HTMLDialogElement>("dialog")!.open).toBe(true);
  });

  it("keeps an open modal host dialog open and stacks on top", async () => {
    stubFetch();
    const hostDialog = document.createElement("dialog");
    document.body.appendChild(hostDialog);
    hostDialog.showModal();
    const close = vi.spyOn(hostDialog, "close");
    const trigger = addTrigger();
    hostDialog.appendChild(trigger);

    await openFromTrigger(trigger);
    expect(close).not.toHaveBeenCalled();
    expect(hostDialog.open).toBe(true);
    expect(q<HTMLDialogElement>("dialog")!.open).toBe(true);
  });

  it("closes on Escape and returns focus to the trigger", async () => {
    stubFetch();
    const trigger = await openFromTrigger();
    await act(() => {
      q("dialog")!.dispatchEvent(new Event("cancel", { cancelable: true }));
    });
    expect(shadow()).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("does not expose window.FormVue", () => {
    expect((window as any).FormVue).toBeUndefined();
  });

  // On desktop the dialog follows its content up to a cap. A fixed height left the
  // phone-handoff step floating in a modal that filled the viewport.
  it("sizes the dialog to its content on desktop and keeps the full screen on mobile", async () => {
    stubFetch();
    await openFromTrigger();
    const css = shadow()!.querySelector("style")!.textContent!;
    const desktop = css.match(/dialog\[data-fv-visualizer\]\{([^}]*)\}/)![1];
    expect(desktop).toContain("height:fit-content");
    expect(desktop).toContain("max-height:min(90dvh,900px)");
    expect(desktop).not.toMatch(/height:\d+vh/);
    expect(css).toMatch(/dialog\[data-fv-visualizer\]\[open\]\{[^}]*display:flex;flex-direction:column/);
    expect(css).toMatch(/@media \(max-width:767px\)\{dialog\[data-fv-visualizer\]\{[^}]*height:100dvh;max-height:none/);
    // Each step stretches to the dialog instead of asking for a full height of its own.
    const wrapper = q("dialog > div")!;
    expect(wrapper.className).toContain("flex-1");
    expect(wrapper.className).not.toContain("h-full");
    const intake = wrapper.firstElementChild as HTMLElement;
    expect(intake.className).toContain("flex-1");
    expect(intake.className).not.toContain("h-full");
  });
});

describe("intake", () => {
  it("renders the QR code and moves to the studio when the photo arrives", async () => {
    let photo: object | null = null;
    stubFetch({ project: () => Response.json({ project: { id: "p1", photo } }) });
    await openFromTrigger();
    await until(() => !!q("[data-fv-qr] svg"));
    expect(q("[data-fv-qr]")!.getAttribute("data-fv-qr")).toContain("handoff=g1");

    photo = { id: "ph1" };
    // The poll runs every 2.5 s.
    await until(() => !!q("iframe"), 400);
    const src = new URL(q<HTMLIFrameElement>("iframe")!.src);
    expect(src.origin + src.pathname).toBe(`${ORIGIN}/rekast/`);
    expect(src.searchParams.get("fv_mode")).toBe("embed");
    expect(src.searchParams.get("handoff")).toBe("g2");
    expect(src.searchParams.has("start")).toBe(false);
  });

  it("sends one text and disables the button while it runs", async () => {
    stubFetch();
    await openFromTrigger();
    const input = q<HTMLInputElement>("#fv-visualizer-phone")!;
    await act(() => {
      input.value = "4155550132";
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    });
    await act(() => { q<HTMLFormElement>("form")!.requestSubmit(); });
    await until(() => !!q('[role="status"]')?.textContent?.includes("on its way"));
    expect(callsTo("/sms")).toHaveLength(1);
    expect(callsTo("/sms")[0]!.body).toEqual({ phone: "+14155550132" });
  });
});

describe("studio", () => {
  async function openStudio() {
    device.desktop = false;
    stubFetch();
    await openFromTrigger();
    await until(() => !!q("iframe"));
    return q<HTMLIFrameElement>("iframe")!;
  }

  it("opens the camera at once on a phone", async () => {
    const iframe = await openStudio();
    const src = new URL(iframe.src);
    expect(src.searchParams.get("start")).toBe("capture");
    expect(iframe.getAttribute("allow")).toBe("camera");
    expect(iframe.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("ignores close messages from another source, origin or sender", async () => {
    const iframe = await openStudio();
    const data = { source: "formvue-visualizer", type: "formvue:close" };
    const post = (init: MessageEventInit) => act(() => { window.dispatchEvent(new MessageEvent("message", init)); });

    await post({ data, origin: ORIGIN, source: window });
    await post({ data, origin: "https://evil.test", source: iframe.contentWindow });
    await post({ data: { ...data, source: "other" }, origin: ORIGIN, source: iframe.contentWindow });
    expect(q("dialog")).not.toBeNull();

    await post({ data, origin: ORIGIN, source: iframe.contentWindow });
    expect(shadow()).toBeNull();
  });
});

describe("review regressions", () => {
  const key = `fv-visualizer:${ORIGIN}:rekast:${SHORT_ID}`;

  it("takes one token when the dialog closes and reopens during start", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    stubFetch({ fi: async () => { await gate; return Response.json({ ok: true, visualizer: { token: "tok" } }); } });

    const trigger = addTrigger();
    await act(() => { trigger.click(); });
    await until(() => callsTo("/api/fi").length === 1);
    await act(() => { q("dialog")!.dispatchEvent(new Event("cancel", { cancelable: true })); });
    expect(shadow()).toBeNull();

    await act(() => { trigger.click(); });
    release();
    await until(() => !!q("#fv-visualizer-phone"));

    expect(callsTo("/api/fi")).toHaveLength(1);
    expect(callsTo("/embed-session")).toHaveLength(1);
  });

  it("takes a new QR grant when the intake reopens", async () => {
    stubFetch();
    await openFromTrigger();
    await until(() => !!q("[data-fv-qr] svg"));
    await act(() => { q("dialog")!.dispatchEvent(new Event("cancel", { cancelable: true })); });
    await openFromTrigger();
    await until(() => !!q("[data-fv-qr] svg"));

    expect(callsTo("/handoff")).toHaveLength(2);
    expect(q("[data-fv-qr]")!.getAttribute("data-fv-qr")).toContain("handoff=g2");
  });

  it("restarts once when the poll and the QR request both find the session expired", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const expired = () => Response.json({ message: "Your kitchen session ended.", error: "PROJECT_SESSION_EXPIRED" }, { status: 404 });
    let polled = false;
    stubFetch({
      handoff: () => (sessions === 1 ? (gate.then(expired) as unknown as Response) : undefined),
      project: async (auth) => {
        if (auth !== "Bearer sess-1") return Response.json({ project: { id: "p1" } });
        polled = true;
        await gate;
        return expired();
      },
    });
    const removeItem = vi.spyOn(window.sessionStorage, "removeItem");

    await openFromTrigger();
    // The first poll runs after 2.5 s.
    await until(() => polled, 400);
    release();
    await until(() => sessions === 2);
    await until(() => !!q("#fv-visualizer-phone"));

    expect(removeItem.mock.calls.filter(([k]) => k === key)).toHaveLength(1);
    expect(callsTo("/api/fi")).toHaveLength(2);
  });

  it("leaves a non-modal host dialog open", async () => {
    stubFetch();
    const hostDialog = document.createElement("dialog");
    document.body.appendChild(hostDialog);
    hostDialog.show();
    const close = vi.spyOn(hostDialog, "close");

    await openFromTrigger();
    expect(close).not.toHaveBeenCalled();
    expect(hostDialog.open).toBe(true);
  });

  it.each([
    ["an unknown https origin", "https://visualizer.example.com", {}],
    ["a local origin without dev", "http://localhost:8787", {}],
  ])("falls back for %s", async (_label, origin, options) => {
    stubFetch({ origin });
    await act(() => FormVue.open(SHORT_ID, options));
    await until(() => !!q("[data-fv-fallback]"));
    expect(callsTo("/api/fi")).toHaveLength(0);
  });

  it("accepts a local origin with the dev option", async () => {
    stubFetch({ origin: "http://localhost:8787" });
    await act(() => FormVue.open(SHORT_ID, { dev: "http://localhost:3000" }));
    await until(() => callsTo("/embed-session").length === 1);
    expect(callsTo("/embed-session")[0]!.url).toBe("http://localhost:8787/front-center/api/embed-session");
    expect(q("[data-fv-fallback]")).toBeNull();
  });

  it("keeps the first copy when the CDN script loads twice", async () => {
    const add = vi.spyOn(document, "addEventListener");
    vi.resetModules();
    await import("./cdn.js");
    const first = (window as any).FormVueVisualizerModal;
    vi.resetModules();
    await import("./cdn.js");

    expect((window as any).FormVueVisualizerModal).toBe(first);
    expect(add.mock.calls.filter(([type]) => type === "click")).toHaveLength(1);
    first.destroy();
    delete (window as any).FormVueVisualizerModal;
  });
});

describe("greptile regressions", () => {
  it("sends nothing in preview and hands the phone to onPreviewSubmit", async () => {
    stubFetch();
    const onPreviewSubmit = vi.fn();
    await act(() => FormVue.open(SHORT_ID, { preview: true, onPreviewSubmit }));
    await until(() => !!q("[data-fv-qr] svg"));
    expect(q("[data-fv-qr]")!.getAttribute("data-fv-qr")).toBe(DEFAULT_VISUALIZER_ORIGIN);

    const input = q<HTMLInputElement>("#fv-visualizer-phone")!;
    await act(() => {
      input.value = "4155550132";
      input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    });
    await act(() => { q<HTMLFormElement>("form")!.requestSubmit(); });
    await until(() => !!q('[role="status"]')?.textContent?.includes("on its way"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(onPreviewSubmit).toHaveBeenCalledWith(expect.objectContaining({ phoneNumber: "+14155550132", embedId: SHORT_ID }));
    expect(calls).toHaveLength(0);
  });

  describe("studio readiness", () => {
    async function openStudio() {
      device.desktop = false;
      visualizerTiming.readyTimeoutMs = 150;
      stubFetch();
      await openFromTrigger();
      await until(() => !!q("iframe"));
      return q<HTMLIFrameElement>("iframe")!;
    }

    it("shows the contact fallback when the studio does not report ready", async () => {
      const iframe = await openStudio();
      // A ready message from the wrong origin does not count.
      await act(() => {
        window.dispatchEvent(new MessageEvent("message", {
          data: { source: "formvue-visualizer", type: "formvue:ready" },
          origin: "https://visualizer.example.com",
          source: iframe.contentWindow,
        }));
      });
      await until(() => !!q("[data-fv-fallback]"));
      expect(q("[data-fv-fallback]")!.getAttribute("data-fv-fallback")).toBe("unavailable");
    });

    it("keeps the studio once it reports ready", async () => {
      const iframe = await openStudio();
      await act(() => {
        window.dispatchEvent(new MessageEvent("message", {
          data: { source: "formvue-visualizer", type: "formvue:ready" },
          origin: ORIGIN,
          source: iframe.contentWindow,
        }));
      });
      await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
      expect(q("iframe")).not.toBeNull();
      expect(q("[data-fv-fallback]")).toBeNull();
    });

    it("shows the contact fallback when the iframe fails to load", async () => {
      visualizerTiming.readyTimeoutMs = 20_000;
      device.desktop = false;
      stubFetch();
      await openFromTrigger();
      await until(() => !!q("iframe"));
      await act(() => { q("iframe")!.dispatchEvent(Object.assign(new Event("error"), { fromTest: true })); });
      expect(q("[data-fv-fallback]")).not.toBeNull();
    });
  });

  it("shows a retry after five failed polls in a row", async () => {
    visualizerTiming.pollMs = 20;
    let failing = true;
    stubFetch({
      project: () => (failing ? Response.json({ message: "Down" }, { status: 503 }) : Response.json({ project: { id: "p1" } })),
    });
    await openFromTrigger();
    await until(() => !!q('[role="alert"]')?.textContent?.includes("cannot check for your photo"));
    const polls = callsTo("/project").length;
    expect(polls).toBe(5);

    failing = false;
    const retry = Array.from(shadow()!.querySelectorAll("button")).find((b) => b.textContent === "Try again")!;
    await act(() => { retry.click(); });
    await until(() => callsTo("/project").length > polls + 1);
    expect(shadow()!.textContent).toContain("Waiting for your phone");
  });

  it("returns focus to the button inside a React or Astro trigger", async () => {
    stubFetch();
    const wrapper = document.createElement("div");
    document.body.appendChild(wrapper);
    FormVue.bind(wrapper, { formId: "f1", id: SHORT_ID });
    const button = wrapper.shadowRoot!.querySelector("button")!;
    button.focus();
    await act(() => { button.click(); });
    // Let the start finish: a start still running would carry into the next test.
    await until(() => !!q("#fv-visualizer-phone"));
    await act(() => { q("dialog")!.dispatchEvent(new Event("cancel", { cancelable: true })); });

    expect(document.activeElement).toBe(wrapper);
    expect(wrapper.shadowRoot!.activeElement).toBe(button);
  });
});

describe("studio page", () => {
  const PAGE = "https://rekast.test/visualizer";
  // The studio opens from "View my renderings" when a look is ready, else from "Open my kitchen".
  const button = () => Array.from(shadow()?.querySelectorAll("button") ?? []).find((b) => ["View my renderings", "Open my kitchen"].includes(b.textContent ?? ""));

  async function photoArrives(routes: Partial<Routes> = {}) {
    visualizerTiming.pollMs = 20;
    visualizerTiming.slideMs = 10;
    let photo: object | null = null;
    stubFetch({ studioPageUrl: PAGE, project: () => Response.json({ project: { id: "p1", photo } }), ...routes });
    await openFromTrigger();
    await until(() => !!q("[data-fv-qr] svg"));
    photo = { id: "ph1" };
    await until(() => !!button());
  }

  it("opens the studio page in a new tab from the click and closes the dialog", async () => {
    const opened = { opener: window };
    const open = vi.spyOn(window, "open").mockReturnValue(opened as unknown as Window);
    await photoArrives();
    expect(q("iframe")).toBeNull();

    // The click calls window.open before it yields, so popup blockers allow it.
    button()!.click();
    expect(open).toHaveBeenCalledWith(`${PAGE}#handoff=g2`, "_blank");
    expect(opened.opener).toBeNull();
    await act(() => {});
    expect(shadow()).toBeNull();
  });

  it("takes a new grant instead of opening a stale one", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue({} as Window);
    await photoArrives();
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 9 * 60_000);

    await act(() => { button()!.click(); });
    expect(open).not.toHaveBeenCalled();
    await until(() => !!button());
    expect(callsTo("/handoff")).toHaveLength(3);

    clock.mockRestore();
    await act(() => { button()!.click(); });
    expect(open).toHaveBeenCalledWith(`${PAGE}#handoff=g3`, "_blank");
  });

  it("shows a link when the browser blocks the new tab", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    await photoArrives();
    await act(() => { button()!.click(); });

    const link = q<HTMLAnchorElement>('[role="alert"] a')!;
    expect(link.href).toBe(`${PAGE}#handoff=g2`);
    expect(link.target).toBe("_blank");
    expect(q("dialog")).not.toBeNull();
  });

  it("takes a new grant when the blocked-tab link has expired", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    await photoArrives();
    await act(() => { button()!.click(); });
    const link = q<HTMLAnchorElement>('[role="alert"] a')!;
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 9 * 60_000);

    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(() => { link.dispatchEvent(click); });
    expect(click.defaultPrevented).toBe(true);
    clock.mockRestore();
    await until(() => !!button());
    expect(callsTo("/handoff")).toHaveLength(3);
  });

  it("stops a phone launch when the visualizer is destroyed during start", async () => {
    device.desktop = false;
    const go = vi.spyOn(visualizerNavigation, "go").mockImplementation(() => {});
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    stubFetch({
      studioPageUrl: PAGE,
      fi: async () => { await gate; return Response.json({ ok: true, visualizer: { token: "tok" } }); },
    });
    await act(() => { addTrigger().click(); });
    await act(() => FormVue.destroy());
    release();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(go).not.toHaveBeenCalled();
    expect(shadow()).toBeNull();
  });

  it("goes to the studio page on a phone without a dialog", async () => {
    device.desktop = false;
    const go = vi.spyOn(visualizerNavigation, "go").mockImplementation(() => {});
    stubFetch({ studioPageUrl: PAGE });
    await act(() => { addTrigger().click(); });
    await until(() => go.mock.calls.length > 0);

    expect(go).toHaveBeenCalledWith(`${PAGE}#handoff=g1&start=capture`);
    expect(shadow()).toBeNull();
  });

  it("leaves out start=capture on a phone when the project has a photo", async () => {
    device.desktop = false;
    window.sessionStorage.setItem(
      `fv-visualizer:${ORIGIN}:rekast:${SHORT_ID}`,
      JSON.stringify({ session: "sess-9", sid: "sid-9" }),
    );
    const go = vi.spyOn(visualizerNavigation, "go").mockImplementation(() => {});
    stubFetch({ studioPageUrl: PAGE, project: () => Response.json({ project: { id: "p1", photo: { id: "ph1" } } }) });
    await act(() => { addTrigger().click(); });
    await until(() => go.mock.calls.length > 0);

    expect(go).toHaveBeenCalledWith(`${PAGE}#handoff=g1`);
    expect(callsTo("/api/fi")).toHaveLength(0);
  });

  it("opens the contact fallback on a phone when the token request fails", async () => {
    device.desktop = false;
    const go = vi.spyOn(visualizerNavigation, "go").mockImplementation(() => {});
    stubFetch({ studioPageUrl: PAGE, fi: () => Response.json({}, { status: 403 }) });
    await act(() => { addTrigger().click(); });
    await until(() => !!q("[data-fv-fallback]"));

    expect(q("[data-fv-fallback]")!.getAttribute("data-fv-fallback")).toBe("bot_check");
    expect(go).not.toHaveBeenCalled();
  });

  it("ignores a studio page URL that is not https", async () => {
    visualizerTiming.pollMs = 20;
    let photo: object | null = null;
    stubFetch({ studioPageUrl: "http://rekast.test/visualizer", project: () => Response.json({ project: { id: "p1", photo } }) });
    await openFromTrigger();
    await until(() => !!q("[data-fv-qr] svg"));
    photo = { id: "ph1" };
    await until(() => !!q("iframe"));
    expect(button()).toBeUndefined();
  });
});

describe("freeLook", () => {
  const done = (key: string, extra: object = {}) => ({ key, status: "done", url: `/front-center/api/media/${key}`, ...extra });

  it("uses the render named by freeLookKey in the renders array", () => {
    const project = { freeLookKey: "b", renders: [done("a"), { key: "b", status: "running" }] };
    expect(freeLook(project)).toEqual({ kind: "wait" });
    expect(freeLook({ ...project, renders: [done("a"), done("b")] })).toEqual({ kind: "done", url: "/front-center/api/media/b" });
  });

  it("falls back to the first done unlocked render without freeLookKey", () => {
    const project = { renders: [{ key: "a", status: "waiting" }, done("b", { locked: true }), done("c")] };
    expect(freeLook(project)).toEqual({ kind: "done", url: "/front-center/api/media/c" });
  });

  it("treats a missing or null locked flag as unlocked", () => {
    expect(freeLook({ freeLookKey: "a", renders: [done("a")] }).kind).toBe("done");
    expect(freeLook({ freeLookKey: "a", renders: [done("a", { locked: null })] }).kind).toBe("done");
  });

  it.each([
    ["failed", { key: "a", status: "failed" }],
    ["done but locked", { key: "a", status: "done", locked: true, url: "/front-center/api/media/a" }],
    ["done without an image", { key: "a", status: "done", url: null }],
  ])("exits when the free look is %s, even while other looks wait", (_label, look) => {
    expect(freeLook({ freeLookKey: "a", renders: [look, { key: "b", status: "waiting" }] }).kind).toBe("exit");
  });

  it("skips malformed renders and reads nullish image fields", () => {
    const project = { renders: [{ key: 7, status: "done" }, null, done("b", { thumbUrl: null })] };
    expect(freeLook(project)).toEqual({ kind: "done", url: "/front-center/api/media/b" });
  });

  it("treats an unknown status as pending", () => {
    expect(freeLook({ freeLookKey: "a", renders: [{ key: "a", status: "queued" }] }).kind).toBe("wait");
  });

  it("keeps reading the project when one top-level field is malformed", () => {
    expect(freeLook({ freeLookKey: 3, queueBlocked: "yes", renders: [done("a")] }).kind).toBe("done");
    expect(freeLook({ renders: "bad" }).kind).toBe("exit");
  });

  it("exits when the queue is blocked or nothing can still finish", () => {
    expect(freeLook({ queueBlocked: true, renders: [{ key: "a", status: "waiting" }] }).kind).toBe("exit");
    expect(freeLook({ renders: [{ key: "a", status: "failed" }, done("b", { locked: true })] }).kind).toBe("exit");
    expect(freeLook({}).kind).toBe("exit");
  });
});

describe("rendering", () => {
  const PAGE = "https://rekast.test/visualizer";
  const seeButton = () => Array.from(shadow()?.querySelectorAll("button") ?? []).find((b) => ["View my renderings", "Open my kitchen"].includes(b.textContent ?? ""));
  const waiting = [{ key: "k1", styleKey: "s", colorKey: "c", status: "waiting" }];
  const ready = [{ key: "k1", styleKey: "s", colorKey: "c", status: "done", url: "/front-center/api/media/m1" }];

  beforeEach(() => {
    visualizerTiming.pollMs = 20;
    visualizerTiming.slideMs = 40;
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:look");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  });

  async function openWithPhoto(project: () => object, routes: Partial<Routes> = {}) {
    let photo: object | null = null;
    stubFetch({
      studioPageUrl: PAGE,
      project: () => Response.json({ project: { id: "p1", photo, freeLookKey: "k1", ...project() } }),
      ...routes,
    });
    await openFromTrigger();
    await until(() => !!q("[data-fv-qr] svg"));
    photo = { id: "ph1" };
    await until(() => !!q("[data-fv-phase]"));
  }

  it("cycles through the value props from /config", async () => {
    await openWithPhoto(() => ({ renders: waiting }));
    const seen = new Set<string>();
    await until(() => {
      const text = q("[data-fv-value-prop]")?.textContent;
      if (text) seen.add(text);
      return seen.size === VALUE_PROPS.length;
    });
    expect(q("[data-fv-value-prop]")!.className).toContain("fv-viewIn");
    expect(callsTo("/config")[0]!.headers.get("x-fv-brand")).toBe("rekast");
  });

  it("shows the props for one full cycle before the free look", async () => {
    visualizerTiming.slideMs = 100;
    await openWithPhoto(() => ({ renders: ready }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(q("[data-fv-rendering]")).not.toBeNull();
    await until(() => !!seeButton(), 300);
    expect(q("h2")!.textContent).toBe("Your first look is ready.");
    await until(() => !!q("img"));
    expect(q<HTMLImageElement>("img")!.src).toBe("blob:look");
  });

  it("loads the free look with the session headers from the visualizer origin", async () => {
    await openWithPhoto(() => ({ renders: ready }));
    await until(() => !!q("img"));
    const media = callsTo("/media/m1")[0]!;
    expect(media.url).toBe(`${API}/media/m1`);
    expect(media.headers.get("authorization")).toBe("Bearer sess-1");
    expect(media.headers.get("x-fv-brand")).toBe("rekast");
  });

  it("revokes the image URL when the dialog closes", async () => {
    await openWithPhoto(() => ({ renders: ready }));
    await until(() => !!q("img"));
    await act(() => { q("dialog")!.dispatchEvent(new Event("cancel", { cancelable: true })); });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:look");
  });

  it("opens the studio page synchronously from the free look", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue({} as Window);
    await openWithPhoto(() => ({ renders: ready }));
    await until(() => !!seeButton());
    seeButton()!.click();
    expect(open).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/rekast\.test\/visualizer#handoff=g\d+$/), "_blank");
  });

  it.each([
    ["render capability is off", {}, { config: () => Response.json({ capabilities: { render: false }, brand: { valueProps: VALUE_PROPS } }) }],
    ["the queue is blocked", { queueBlocked: true, renders: waiting }, {}],
    ["nothing is waiting or running", { renders: [{ key: "k1", status: "failed" }] }, {}],
  ])("shows the button without an image at once when %s", async (_label, project, routes) => {
    // A full cycle would take 40 s: an exit must not wait for it.
    visualizerTiming.slideMs = 10_000;
    await openWithPhoto(() => project, routes as Partial<Routes>);
    await until(() => !!seeButton(), 100);
    expect(q("h2")!.textContent).toBe("Your photo is saved.");
    expect(q("img")).toBeNull();
  });

  it("shows the button without an image after five failed polls", async () => {
    let photo: object | null = null;
    let fail = false;
    stubFetch({
      studioPageUrl: PAGE,
      project: () => (fail ? Response.json({}, { status: 503 }) : Response.json({ project: { id: "p1", photo, renders: waiting } })),
    });
    await openFromTrigger();
    photo = { id: "ph1" };
    await until(() => !!q("[data-fv-rendering]"));
    fail = true;
    await until(() => !!seeButton(), 300);
    expect(q("img")).toBeNull();
  });

  it("gives up after the visible wait time", async () => {
    visualizerTiming.renderWaitMs = 200;
    await openWithPhoto(() => ({ renders: waiting }));
    await until(() => !!seeButton(), 300);
    expect(q("h2")!.textContent).toBe("Your photo is saved.");
  });

  it("returns to the rendering view on reopen while the look renders", async () => {
    window.sessionStorage.setItem(`fv-visualizer:${ORIGIN}:rekast:${SHORT_ID}`, JSON.stringify({ session: "sess-9", sid: "sid-9" }));
    stubFetch({ studioPageUrl: PAGE, project: () => Response.json({ project: { id: "p1", photo: { id: "ph1" }, freeLookKey: "k1", renders: waiting } }) });
    await openFromTrigger();
    expect(q("[data-fv-rendering]")).not.toBeNull();
    expect(callsTo("/api/fi")).toHaveLength(0);
  });

  it("goes straight to the button on reopen when no look will come", async () => {
    window.sessionStorage.setItem(`fv-visualizer:${ORIGIN}:rekast:${SHORT_ID}`, JSON.stringify({ session: "sess-9", sid: "sid-9" }));
    stubFetch({ studioPageUrl: PAGE, project: () => Response.json({ project: { id: "p1", photo: { id: "ph1" }, queueBlocked: true, renders: waiting } }) });
    await openFromTrigger();
    expect(q("[data-fv-rendering]")).toBeNull();
    await until(() => !!seeButton());
    expect(q("h2")!.textContent).toBe("Your photo is saved.");
  });

  it("starts the minimum time on mount when /config stalls", async () => {
    visualizerTiming.slideMs = 150;
    visualizerTiming.configTimeoutMs = 5000;
    await openWithPhoto(() => ({ renders: ready }), { config: () => new Promise<Response>(() => {}) as unknown as Response });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(q("[data-fv-rendering]")).not.toBeNull();
    // One slide from mount, with no value props known yet.
    await until(() => !!q("img"), 300);
  });

  it("gives up on a stalled /config after the timeout", async () => {
    let aborted = false;
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => { aborted = true; reject(new DOMException("aborted", "AbortError")); });
    })));
    const { getConfig } = await import("./api.js");
    const ctx = { shortId: SHORT_ID, brand: "rekast", origin: ORIGIN, apiBase: API, session: "s", sid: "x" };
    await expect(getConfig(ctx, 30)).rejects.toThrow();
    expect(aborted).toBe(true);
  });

  it("keeps render: false when a value prop is malformed", async () => {
    stubFetch({
      config: () => Response.json({ capabilities: { render: false }, brand: { valueProps: [{ icon: "rocket", text: "x" }, VALUE_PROPS[0]] } }),
    });
    const { getConfig } = await import("./api.js");
    const ctx = { shortId: SHORT_ID, brand: "rekast", origin: ORIGIN, apiBase: API, session: "s", sid: "x" };
    expect(await getConfig(ctx)).toEqual({ canRender: false, valueProps: [VALUE_PROPS[0]], story: [] });
  });

  it("keeps the ready copy without an image when the free look fails to load", async () => {
    await openWithPhoto(() => ({ renders: [{ key: "k1", status: "done", url: "/front-center/api/media/missing" }] }));
    await until(() => !!seeButton(), 300);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(q("img")).toBeNull();
    expect(q("h2")!.textContent).toBe("Your first look is ready.");
  });

  it("goes straight to the free look on reopen when it is done", async () => {
    window.sessionStorage.setItem(`fv-visualizer:${ORIGIN}:rekast:${SHORT_ID}`, JSON.stringify({ session: "sess-9", sid: "sid-9" }));
    stubFetch({ studioPageUrl: PAGE, project: () => Response.json({ project: { id: "p1", photo: { id: "ph1" }, freeLookKey: "k1", renders: ready } }) });
    await openFromTrigger();
    expect(q("[data-fv-rendering]")).toBeNull();
    await until(() => !!q("img"));
  });

  it("shows a static list with reduced motion and keeps it for the minimum time", async () => {
    visualizerTiming.reducedMotionMinMs = 250;
    vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({ matches: query.includes("reduce"), media: query } as MediaQueryList));
    await openWithPhoto(() => ({ renders: ready }));
    await until(() => q('[data-fv-value-props="static"]')?.querySelectorAll("li").length === 4);
    expect(q('[data-fv-value-props="static"]')!.querySelectorAll("li")).toHaveLength(4);
    expect(q("[data-fv-value-prop]")).toBeNull();
    expect(q("[data-fv-spinner]")!.className).not.toContain("fv-spin");
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(q("[data-fv-rendering]")).not.toBeNull();
    await until(() => !!seeButton(), 300);
  });

  it("refuses a media URL on another origin", async () => {
    stubFetch();
    const ctx = { shortId: SHORT_ID, brand: "rekast", origin: ORIGIN, apiBase: API, session: "s", sid: "x" };
    await expect(fetchMediaBlob(ctx, "https://evil.test/front-center/api/media/m1")).rejects.toThrow();
    await expect(fetchMediaBlob(ctx, "//evil.test/m1")).rejects.toThrow();
    await expect(fetchMediaBlob(ctx, "/front-center/api/project")).rejects.toThrow();
    await expect(fetchMediaBlob(ctx, `${ORIGIN}/other/media/m1`)).rejects.toThrow();
    expect(calls).toHaveLength(0);

    await fetchMediaBlob(ctx, "/front-center/api/media/m1");
    const init = (fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]![1];
    expect(init.redirect).toBe("error");
  });
});

describe("brand theme, milestones and story", () => {
  const PAGE = "https://rekast.test/visualizer";
  const THEME = {
    ink: "#002b32", accent: "#036c7d", accentDark: "#036c7d", paper: "#fafaf7", panel: "#f5f1e3", muted: "#5b6565",
    displayFont: "/front-center/assets/archivo-expanded-light.ttf", bodyFont: "/front-center/assets/archivo-regular.ttf",
  };
  const STORY = [
    { title: "Save money.", body: "Keep sound boxes.", image: "/front-center/assets/story-save-money.webp" },
    { title: "Done in days.", body: "Installed in 2 to 4 days.", image: "/front-center/assets/story-days.webp", note: "Ask for a written estimate." },
    { title: "Less mess.", body: "Your layout stays.", image: "/front-center/assets/story-less-mess.webp" },
  ];
  const brandConfig = (brand: object) => () => Response.json({ capabilities: { render: true }, brand: { id: "rekast", valueProps: VALUE_PROPS, ...brand } });
  const themed = () => document.querySelector<HTMLElement>("[data-formvue-visualizer-host]")!;

  beforeEach(() => {
    visualizerTiming.pollMs = 20;
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  });

  it("sets the colours and fonts from the options on the dialog element", async () => {
    stubFetch({ config: brandConfig({ theme: THEME }) });
    const { FormVue: Visualizer } = await import("./index.js");
    await act(() => Visualizer.open(SHORT_ID, {
      colors: { button: "#036c7d", buttonText: "#ffffff", background: "#fafaf7", foreground: "#002b32", accent: "#036c7d", muted: "#f5f1e3", mutedForeground: "#5b6565", border: "#d7dedb" },
      fontFamily: "Archivo",
      displayFontFamily: "Archivo Expanded",
    }));
    await until(() => !!q("dialog") && !q('[role="status"]')?.textContent?.includes("Opening the visualizer"));
    expect(themed().style.getPropertyValue("--fv-theme-primary")).toBe("#036c7d");
    expect(themed().style.getPropertyValue("--fv-button-bg")).toBe("#036c7d");
    expect(themed().style.getPropertyValue("--fv-theme-brand")).toBe("#036c7d");
    expect(themed().style.getPropertyValue("--fv-theme-background")).toBe("#fafaf7");
    expect(themed().style.getPropertyValue("--fv-theme-card")).toBe("#fafaf7");
    expect(themed().style.getPropertyValue("--fv-theme-card-foreground")).toBe("#002b32");
    expect(themed().style.getPropertyValue("--fv-theme-font")).toContain('"Archivo"');
    expect(themed().style.getPropertyValue("--fv-display-font")).toContain('"Archivo Expanded"');
    // The dialog loads no fonts: the host page already has them.
    expect(document.querySelector("[data-fv-fonts]")).toBeNull();
  });

  it("ignores a theme sent by /config", async () => {
    stubFetch({ config: brandConfig({ theme: THEME }) });
    await openFromTrigger();
    expect(themed().style.getPropertyValue("--fv-theme-brand")).toBe("");
    expect(themed().style.getPropertyValue("--fv-theme-background")).toBe("");
  });

  it("ticks the link and camera milestones on the intake", async () => {
    let progress: object | undefined;
    stubFetch({ project: () => Response.json({ project: { id: "p1", photo: null, progress } }) });
    await openFromTrigger();
    await until(() => !!q("[data-fv-milestone=link]"));
    expect(q("[data-fv-milestone=link]")!.hasAttribute("data-done")).toBe(false);
    progress = { linkOpenedAt: "2026-10-16T12:00:00Z" };
    await until(() => !!q("[data-fv-milestone=link][data-done]"));
    expect(q("[data-fv-milestones]")!.textContent).toContain("Link opened on your phone");
    progress = { linkOpenedAt: "2026-10-16T12:00:00Z", cameraOpenedAt: "2026-10-16T12:00:05Z" };
    await until(() => !!q("[data-fv-milestone=camera][data-done]"));
    expect(q("[data-fv-milestones]")!.textContent).toContain("Waiting for your kitchen photo");
  });

  it("shows the stepper, the visitor's photo and the brand story while the look renders", async () => {
    visualizerTiming.storyMs = 30;
    let photo: object | null = null;
    stubFetch({
      studioPageUrl: PAGE,
      config: brandConfig({ desktopStory: STORY }),
      project: () => Response.json({ project: { id: "p1", photo, freeLookKey: "k1", renders: [{ key: "k1", status: "running" }] } }),
    });
    await openFromTrigger();
    photo = { id: "ph1", url: "/front-center/api/media/ph1" };
    await until(() => !!q("[data-fv-rendering]"));
    // A visualizer without milestones still shows the earlier steps as done once the photo is in.
    expect(Array.from(shadow()!.querySelectorAll("[data-fv-step]")).map((s) => s.getAttribute("data-fv-step"))).toEqual(["done", "done", "done", "active", "todo"]);
    expect(q("[aria-current=step]")!.textContent).toContain("Creating your look");
    await until(() => !!q("[data-fv-photo]"));
    expect(callsTo("/media/ph1")).toHaveLength(1);
    expect(q<HTMLImageElement>("[data-fv-story-slide] img")!.src).toBe(`${ORIGIN}/front-center/assets/story-save-money.webp`);
    const seen = new Set<string>();
    await until(() => { seen.add(q("[data-fv-story-slide] h3")!.textContent!); return seen.size === STORY.length; });
    const pause = Array.from(shadow()!.querySelectorAll("button")).find((b) => b.textContent === "Pause")!;
    await act(() => { pause.click(); });
    expect(pause.getAttribute("aria-pressed")).toBe("true");
    const shown = q("[data-fv-story-slide]")!.getAttribute("data-fv-story-slide");
    await act(() => new Promise((resolve) => setTimeout(resolve, 120)));
    expect(q("[data-fv-story-slide]")!.getAttribute("data-fv-story-slide")).toBe(shown);
  });

  it("shows the story from a /config that arrives after the view opens", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let photo: object | null = null;
    stubFetch({
      studioPageUrl: PAGE,
      config: (async () => { await gate; return brandConfig({ desktopStory: STORY })(); }) as unknown as () => Response,
      project: () => Response.json({ project: { id: "p1", photo, renders: [{ key: "k1", status: "running" }] } }),
    });
    await openFromTrigger();
    photo = { id: "ph1" };
    await until(() => !!q("[data-fv-rendering]"));
    expect(q("[data-fv-story-slide]")).toBeNull();
    release();
    await until(() => !!q("[data-fv-story-slide]"));
  });

  it("asks for a studio grant only when the result shows", async () => {
    let photo: object | null = null;
    let renders: object[] = [{ key: "k1", status: "running" }];
    stubFetch({ studioPageUrl: PAGE, project: () => Response.json({ project: { id: "p1", photo, freeLookKey: "k1", renders } }) });
    await openFromTrigger();
    await until(() => !!q("[data-fv-qr] svg"));
    const intakeGrants = callsTo("/handoff").length;
    photo = { id: "ph1" };
    await until(() => !!q("[data-fv-rendering]"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(callsTo("/handoff")).toHaveLength(intakeGrants);
    renders = [{ key: "k1", status: "failed" }];
    await until(() => q("[data-fv-phase]")?.getAttribute("data-fv-phase") === "exit");
    await until(() => callsTo("/handoff").length === intakeGrants + 1);
  });

  it("reads the render check again on each open", async () => {
    let render = false;
    stubFetch({ config: () => Response.json({ capabilities: { render }, brand: { id: "rekast" } }) });
    const { brandConfig: load } = await import("./api.js");
    // Its own brand key: a start left over from an earlier case can still fill the "rekast" entry.
    const ctx = { brand: "cache-case", apiBase: API };
    expect((await load(ctx))!.canRender).toBe(false);
    render = true;
    expect((await load(ctx))!.canRender).toBe(true);
    render = false;
    expect((await load(ctx))!.canRender).toBe(false);
    expect(callsTo("/config")).toHaveLength(3);
    // Overlapping loads share one request.
    await Promise.all([load(ctx), load(ctx)]);
    expect(callsTo("/config")).toHaveLength(4);
  });

  it("shows a finished look on reopen even when no new look can render", async () => {
    window.sessionStorage.setItem(`fv-visualizer:${ORIGIN}:rekast:${SHORT_ID}`, JSON.stringify({ session: "sess-9", sid: "sid-9" }));
    stubFetch({
      studioPageUrl: PAGE,
      config: () => Response.json({ capabilities: { render: false }, brand: { id: "rekast" } }),
      project: () => Response.json({ project: { id: "p1", photo: { id: "ph1" }, freeLookKey: "k1", renders: [{ key: "k1", status: "done", url: "/front-center/api/media/m1" }] } }),
    });
    await openFromTrigger();
    await until(() => q("[data-fv-phase]")?.getAttribute("data-fv-phase") === "done");
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(q("[data-fv-phase]")!.getAttribute("data-fv-phase")).toBe("done");
  });

  it("moves focus to the heading of each new view", async () => {
    let photo: object | null = null;
    stubFetch({ studioPageUrl: PAGE, project: () => Response.json({ project: { id: "p1", photo, renders: [{ key: "k1", status: "running" }] } }) });
    await openFromTrigger();
    await until(() => shadow()!.activeElement?.id === "fv-visualizer-title");
    expect(shadow()!.activeElement!.textContent).toContain("Your camera.");
    photo = { id: "ph1" };
    await until(() => shadow()!.activeElement?.textContent === "Your first look is on its way.");
  });

  it("shows the story as a static list with reduced motion", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({ matches: query.includes("reduce"), media: query } as MediaQueryList));
    let photo: object | null = null;
    stubFetch({
      studioPageUrl: PAGE,
      config: brandConfig({ desktopStory: STORY }),
      project: () => Response.json({ project: { id: "p1", photo, renders: [{ key: "k1", status: "running" }] } }),
    });
    await openFromTrigger();
    photo = { id: "ph1" };
    await until(() => !!q('[data-fv-story="static"]'));
    expect(q('[data-fv-story="static"]')!.querySelectorAll("li")).toHaveLength(STORY.length);
    expect(q("[data-fv-story-slide]")).toBeNull();
  });
});
