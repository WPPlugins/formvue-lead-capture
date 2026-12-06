import { afterEach, describe, expect, it, vi } from "vitest";

import fixture from "./fixtures/growth-events.json";
import {
  CMP_TIMEOUT_MS,
  TOKEN_PREFIXES,
  UTM_KEYS,
  UTM_MAX_LENGTH,
  createCustomerCapture,
  isTokenLikeSegment,
  looksLikeCapability,
  looksLikePii,
  pathTemplate,
  readCustomerAnalytics,
  resolveAnonymousId,
  resolveConsent,
  sanitizeUtm,
  type CustomerAnalyticsConfig,
} from "./customer-analytics.js";

const TOKEN = "phc_workspace123";
const config = (over: Partial<CustomerAnalyticsConfig> = {}): CustomerAnalyticsConfig => ({
  projectToken: TOKEN,
  host: "https://h.formvue.com",
  consentDefault: { analytics: true, ads: true },
  workspace: "t_ws1",
  ...over,
});

function storage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
    key: (i) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
}

function page({
  url = "https://www.frontandcenter.com/sample-door/k3Jd9sLq2mZx8PwT4vYb?utm_source=meta&utm_medium=paid_social&utm_campaign=spring_sale&utm_id=120210000000000&utm_term=120210000000001&utm_content=120210000000002&fbclid=IwAR0abc&email=a%40b.com",
  cookie = "",
  ...extra
}: Record<string, any> = {}) {
  return {
    location: new URL(url),
    document: { cookie },
    navigator: {},
    localStorage: storage(),
    sessionStorage: storage(),
    ...extra,
  } as any;
}

type Post = { url: string; body: any; init: RequestInit };
function stubFetch(answer: () => Promise<Response> = async () => new Response("{}")) {
  const posts: Post[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      posts.push({ url, body: JSON.parse(String(init.body)), init });
      return answer();
    }),
  );
  return posts;
}

afterEach(() => vi.unstubAllGlobals());

describe("the contract pin", () => {
  it("matches Revenue's fixture for the two events and the UTM rules", () => {
    expect(fixture.utmKeys).toEqual([...UTM_KEYS]);
    expect(fixture.utmMaxLength).toBe(UTM_MAX_LENGTH);
    expect(fixture.tokenPrefixes).toEqual([...TOKEN_PREFIXES]);
    expect(fixture.surfaces).toContain("embed_checkout");
    const sent = ["workspace", "surface", "offer_key", "journey_id", "landing_host", "landing_path", ...UTM_KEYS];
    for (const name of ["checkout_started", "checkout_redirected"]) {
      const event = fixture.events.find((e) => e.name === name);
      expect(event?.channel, name).toBe("browser");
      expect(event?.props.map((p) => p.name), name).toEqual(expect.arrayContaining(sent));
    }
  });

  it("agrees with the fixture's vectors", () => {
    for (const v of fixture.vectors.pii.yes) expect(looksLikePii(v), v).toBe(true);
    for (const v of fixture.vectors.pii.no) expect(looksLikePii(v), v).toBe(false);
    for (const v of fixture.vectors.tokenLikeSegment.yes) expect(isTokenLikeSegment(v), v).toBe(true);
    for (const v of fixture.vectors.tokenLikeSegment.no) expect(isTokenLikeSegment(v), v).toBe(false);
  });

  it("templates a path", () => {
    expect(pathTemplate("/sample-door/k3Jd9sLq2mZx8PwT4vYb/wc_order_x")).toBe("/sample-door/:token/:token");
  });
});

describe("readCustomerAnalytics", () => {
  it("reads the target, defaults a missing consent default to denied, refuses a bad host", () => {
    expect(readCustomerAnalytics(null)).toBeNull();
    expect(readCustomerAnalytics({ projectToken: TOKEN, host: "http://h.formvue.com" })).toBeNull();
    expect(readCustomerAnalytics({ projectToken: "", host: "https://h.formvue.com" })).toBeNull();
    expect(readCustomerAnalytics({ projectToken: TOKEN, host: "https://h.formvue.com/" })).toEqual({
      projectToken: TOKEN,
      host: "https://h.formvue.com",
      consentDefault: { analytics: false, ads: false },
    });
    expect(
      readCustomerAnalytics({
        projectToken: TOKEN,
        host: "https://h.formvue.com",
        consentDefault: { analytics: true, ads: false },
        workspace: "t_ws1",
      }),
    ).toEqual({ projectToken: TOKEN, host: "https://h.formvue.com", consentDefault: { analytics: true, ads: false }, workspace: "t_ws1" });
  });
});

describe("consent", () => {
  it("uses the workspace default without any signal", async () => {
    expect(await resolveConsent(config({ consentDefault: { analytics: true, ads: false } }), page())).toEqual({
      analytics: { state: "granted", source: "workspace_default" },
      ads: { state: "denied", source: "workspace_default" },
    });
  });

  it("follows a TCF consent manager over the default", async () => {
    const tcf = (consents: Record<number, boolean>) => ({
      __tcfapi: (_c: string, _v: number, cb: (d: unknown, ok: boolean) => void) =>
        cb({ gdprApplies: true, purpose: { consents } }, true),
    });
    expect(await resolveConsent(config(), page(tcf({ 1: true, 8: true })))).toEqual({
      analytics: { state: "granted", source: "cmp" },
      ads: { state: "denied", source: "cmp" },
    });
    expect(
      await resolveConsent(config({ consentDefault: { analytics: false, ads: false } }), page(tcf({ 1: true, 4: true, 7: true, 8: true }))),
    ).toEqual({ analytics: { state: "granted", source: "cmp" }, ads: { state: "granted", source: "cmp" } });
  });

  it("reads Google Consent Mode from the dataLayer, the last update winning", async () => {
    const dataLayer = [
      ["consent", "default", { analytics_storage: "denied", ad_storage: "denied" }],
      ["consent", "update", { analytics_storage: "granted" }],
    ];
    expect(await resolveConsent(config(), page({ dataLayer }))).toEqual({
      analytics: { state: "granted", source: "cmp" },
      ads: { state: "denied", source: "cmp" },
    });
  });

  it("GPC always denies ads, even over a consent manager's grant", async () => {
    const gcm = { dataLayer: [["consent", "update", { analytics_storage: "granted", ad_storage: "granted" }]] };
    expect(await resolveConsent(config(), page({ ...gcm, navigator: { globalPrivacyControl: true } }))).toEqual({
      analytics: { state: "granted", source: "cmp" },
      ads: { state: "denied", source: "gpc" },
    });
  });

  it("denies both purposes when a TCF manager does not answer or fails, never as the manager's denial", async () => {
    // Revenue drops a claimed workspace default, so the journey's stored
    // consent and the contact are not marked denied for good.
    const denied = { state: "denied", source: "workspace_default" };
    vi.useFakeTimers();
    try {
      const silent = page({ __tcfapi: () => undefined });
      const pending = resolveConsent(config(), silent);
      await vi.advanceTimersByTimeAsync(CMP_TIMEOUT_MS);
      expect(await pending).toEqual({ analytics: denied, ads: denied });
    } finally {
      vi.useRealTimers();
    }
    const failing = page({ __tcfapi: (_c: string, _v: number, cb: (d: unknown, ok: boolean) => void) => cb(null, false) });
    expect(await resolveConsent(config(), failing)).toEqual({ analytics: denied, ads: denied });
    // An explicit signal keeps its own source.
    const gpc = page({ __tcfapi: () => undefined, navigator: { globalPrivacyControl: true } });
    vi.useFakeTimers();
    try {
      const pending = resolveConsent(config(), gpc);
      await vi.advanceTimersByTimeAsync(CMP_TIMEOUT_MS);
      expect((await pending).ads).toEqual({ state: "denied", source: "gpc" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("treats an open TCF banner or a response without consents as no answer", async () => {
    const denied = { state: "denied", source: "workspace_default" };
    const tcf = (data: unknown) => ({
      __tcfapi: (_c: string, _v: number, cb: (d: unknown, ok: boolean) => void) => cb(data, true),
    });
    for (const data of [
      { gdprApplies: true, eventStatus: "cmpuishown", purpose: { consents: {} } },
      { gdprApplies: true, eventStatus: "tcloaded" },
    ]) {
      expect(await resolveConsent(config(), page(tcf(data)))).toEqual({ analytics: denied, ads: denied });
    }
  });

  it("merges gtag's state over the dataLayer key by key", async () => {
    const win = page({
      google_tag_data: { ics: { entries: { ad_storage: { default: true } } } },
      dataLayer: [["consent", "default", { analytics_storage: "denied", ad_storage: "denied" }]],
    });
    const consent = await resolveConsent(config(), win);
    expect(consent.analytics).toEqual({ state: "denied", source: "cmp" });
    expect(consent.ads).toEqual({ state: "granted", source: "cmp" });
  });

  it("reads gtag's own consent state before the dataLayer commands", async () => {
    const win = page({
      google_tag_data: { ics: { entries: { analytics_storage: { default: true, update: false } } } },
      dataLayer: [["consent", "default", { analytics_storage: "granted" }]],
    });
    expect((await resolveConsent(config(), win)).analytics).toEqual({ state: "denied", source: "cmp" });
  });

  it("honours the page's PostHog opt-out", async () => {
    const win = page({ posthog: { has_opted_out_capturing: () => true } });
    expect(await resolveConsent(config(), win)).toEqual({
      analytics: { state: "denied", source: "posthog_opt_out" },
      ads: { state: "denied", source: "posthog_opt_out" },
    });
    expect((await resolveConsent(config(), page({ cookie: `__ph_opt_in_out_${TOKEN}=0` }))).analytics.state).toBe("denied");
  });
});

describe("the anonymous id", () => {
  it("is our own first-party ID and never the host page's PostHog ID", () => {
    const cookie = `ph_${TOKEN}_posthog=${encodeURIComponent(JSON.stringify({ distinct_id: "from-cookie" }))}`;
    const win = page({ cookie, posthog: { config: { token: TOKEN }, get_distinct_id: () => "from-instance" } });
    const own = resolveAnonymousId(TOKEN, win);
    expect(own).toMatch(/^[0-9a-f-]{36}$/);
    expect(win.localStorage.getItem(`fv_aid_${TOKEN}`)).toBe(own);
    expect(resolveAnonymousId(TOKEN, win)).toBe(own);
  });
});

describe("the journey", () => {
  const fb = "_fbc=fb.1.1700000000.IwAR0abc; _fbp=fb.1.1700000000.123456";

  it("carries consent, utm, click ids and the landing page template; nothing else from the URL", async () => {
    const win = page({ cookie: fb });
    const journey = await createCustomerCapture(config(), { surface: "embed_checkout", win }).journey();
    expect(journey).toEqual({
      journeyId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      anonymousId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      consent: {
        analytics: { state: "granted", source: "workspace_default" },
        ads: { state: "granted", source: "workspace_default" },
      },
      utm: {
        utm_source: "meta",
        utm_medium: "paid_social",
        utm_campaign: "spring_sale",
        utm_id: "120210000000000",
        utm_term: "120210000000001",
        utm_content: "120210000000002",
      },
      clickIds: { fbclid: "IwAR0abc", fbc: "fb.1.1700000000.IwAR0abc", fbp: "fb.1.1700000000.123456" },
      landingPage: "https://www.frontandcenter.com/sample-door/:token",
    });
    expect(JSON.stringify(journey)).not.toContain("a@b.com");
    expect(journey!.utm).not.toHaveProperty("fbclid");
  });

  it("without analytics: no anonymous id, nothing stored, the denial still travels", async () => {
    const win = page({ cookie: `ph_${TOKEN}_posthog=${encodeURIComponent('{"distinct_id":"x"}')}; ${fb}` });
    const capture = createCustomerCapture(config({ consentDefault: { analytics: false, ads: false } }), {
      surface: "embed_checkout",
      win,
    });
    const journey = await capture.journey();
    expect(journey).not.toHaveProperty("anonymousId");
    expect(journey).not.toHaveProperty("clickIds");
    expect(journey!.consent.analytics).toEqual({ state: "denied", source: "workspace_default" });
    expect(win.localStorage.length).toBe(0);
    expect(win.sessionStorage.length).toBe(0);
  });

  it("GPC: no click ids", async () => {
    const win = page({ cookie: fb, navigator: { globalPrivacyControl: true } });
    const journey = await createCustomerCapture(config(), { surface: "embed_checkout", win }).journey();
    expect(journey!.consent.ads).toEqual({ state: "denied", source: "gpc" });
    expect(journey).not.toHaveProperty("clickIds");
    expect(journey!.anonymousId).toBeDefined();
  });

  it("keeps the first landing page after the visitor goes to another page", async () => {
    const win = page();
    const first = createCustomerCapture(config(), { surface: "embed_checkout", win });
    await first.journey();
    win.location = new URL("https://www.frontandcenter.com/checkout");
    const later = await createCustomerCapture(config(), { surface: "embed_checkout", win }).journey();
    expect(later!.utm?.utm_source).toBe("meta");
    expect(later!.landingPage).toBe("https://www.frontandcenter.com/sample-door/:token");
  });

  it("reads the page when the embed loads, before consent answers", async () => {
    const win = page();
    const capture = createCustomerCapture(config(), { surface: "embed_checkout", win });
    win.location = new URL("https://www.frontandcenter.com/checkout");
    expect((await capture.journey())!.utm?.utm_source).toBe("meta");
  });

  it("keeps a stored first landing page when consent is granted later", async () => {
    const win = page();
    await createCustomerCapture(config(), { surface: "embed_checkout", win }).journey();
    win.location = new URL("https://www.frontandcenter.com/other?utm_source=google");
    const denied = createCustomerCapture(config({ consentDefault: { analytics: false, ads: false } }), {
      surface: "embed_checkout",
      win,
    });
    expect((await denied.journey())!.utm?.utm_source).toBe("meta");
  });

  it("keeps one journey id for the visit", async () => {
    const win = page();
    const a = await createCustomerCapture(config(), { surface: "embed_checkout", win }).journey();
    const b = await createCustomerCapture(config(), { surface: "embed_checkout", win }).journey();
    expect(b!.journeyId).toBe(a!.journeyId);
  });
});

describe("capture", () => {
  it("posts a contract event to the workspace host with the token", async () => {
    const posts = stubFetch();
    const win = page();
    const capture = createCustomerCapture(config(), { surface: "embed_checkout", win });
    await capture.capture("checkout_started", { offer_key: "sample_door" });
    expect(posts).toHaveLength(1);
    const [post] = posts;
    expect(post!.url).toBe("https://h.formvue.com/i/v0/e/");
    expect(post!.init.keepalive).toBe(true);
    const journey = await capture.journey();
    expect(post!.body).toEqual({
      api_key: TOKEN,
      event: "checkout_started",
      distinct_id: win.localStorage.getItem(`fv_aid_${TOKEN}`),
      timestamp: expect.any(String),
      uuid: expect.any(String),
      properties: {
        workspace: "t_ws1",
        surface: "embed_checkout",
        offer_key: "sample_door",
        journey_id: journey!.journeyId,
        utm_source: "meta",
        utm_medium: "paid_social",
        utm_campaign: "spring_sale",
        utm_id: "120210000000000",
        utm_term: "120210000000001",
        utm_content: "120210000000002",
        landing_host: "www.frontandcenter.com",
        landing_path: "/sample-door/:token",
        $current_url:
          "https://www.frontandcenter.com/sample-door/:token?utm_source=meta&utm_medium=paid_social&utm_campaign=spring_sale&utm_id=120210000000000&utm_term=120210000000001&utm_content=120210000000002",
        $pathname: "/sample-door/:token",
        $host: "www.frontandcenter.com",
      },
    });
    // No PII, no click id, no other query parameter.
    const raw = JSON.stringify(post!.body);
    for (const leak of ["a@b.com", "a%40b.com", "fbclid", "IwAR0abc", "k3Jd9sLq2mZx8PwT4vYb"]) {
      expect(raw).not.toContain(leak);
    }
  });

  it("sends nothing without analytics consent, and creates no id", async () => {
    const posts = stubFetch();
    const instance = { config: { token: TOKEN }, get_distinct_id: vi.fn(() => "anon-1") };
    const win = page({ posthog: instance });
    const capture = createCustomerCapture(config({ consentDefault: { analytics: false, ads: true } }), {
      surface: "embed_checkout",
      win,
    });
    await capture.capture("checkout_started", { offer_key: "sample_door" });
    await capture.capture("checkout_redirected", { offer_key: "sample_door" });
    expect(posts).toHaveLength(0);
    expect(instance.get_distinct_id).not.toHaveBeenCalled();
    expect(win.localStorage.length).toBe(0);
  });

  it("sends nothing without a workspace id", async () => {
    const posts = stubFetch();
    const win = page();
    await createCustomerCapture(config({ workspace: undefined }), { surface: "embed_checkout", win }).capture(
      "checkout_started",
    );
    expect(posts).toHaveLength(0);
  });

  it("never rejects when the endpoint fails", async () => {
    stubFetch(async () => {
      throw new TypeError("network");
    });
    await expect(
      createCustomerCapture(config(), { surface: "embed_checkout", win: page() }).capture("checkout_started"),
    ).resolves.toBeUndefined();
  });
});

describe("the capability filter", () => {
  it("removes a UTM value that can carry a capability, as Revenue does", () => {
    const keep = [
      "black_friday_2026",
      "Spring Sale 2026 - Video 3",
      "retarget-q4-2026-lookalike",
      "120210000000000001",
      "spring_sale",
      "meta",
    ];
    const refuse = [
      "7a2b9c4d-1e3f-4a5b-8c6d-9e0f1a2b3c4d",
      "ref_k3Jd9sLq2mZx8PwT4vYb",
      "k3Jd9sLq2mZx8PwT4vYbQ1",
      "wc_order_AbC123xyz",
      "x_wc_order_AbC",
      "spring?key=abc",
      "a&tid=123",
      "phc_x",
    ];
    for (const value of keep) {
      expect(looksLikeCapability(value), value).toBe(false);
      expect(sanitizeUtm({ utm_campaign: value }), value).toEqual({ utm_campaign: value });
    }
    for (const value of refuse) {
      expect(looksLikeCapability(value), value).toBe(true);
      expect(sanitizeUtm({ utm_campaign: value }), value).toEqual({});
    }
  });
});

describe("the landing path", () => {
  it("replaces a path segment that looks like PII or a capability", () => {
    expect(pathTemplate("/account/jane@example.com/orders")).toBe("/account/:token/orders");
    expect(pathTemplate("/account/jane%40example.com")).toBe("/account/:token");
    expect(pathTemplate("/o/7a2b9c4d-1e3f-4a5b-8c6d-9e0f1a2b3c4d")).toBe("/o/:token");
    expect(pathTemplate("/sample-door/kitchens")).toBe("/sample-door/kitchens");
  });
});

describe("the stored landing page", () => {
  it("keeps clean UTM values only, and the Meta click ID only with ads consent", async () => {
    stubFetch();
    const url =
      "https://www.frontandcenter.com/x?utm_source=meta&utm_campaign=jane@example.com&utm_content=ref_k3Jd9sLq2mZx8PwT4vYb&fbclid=IwAR0abc&email=a%40b.com";
    const adsDenied = page({ url, navigator: { globalPrivacyControl: true } });
    const capture = createCustomerCapture(config(), { surface: "embed_checkout", win: adsDenied });
    await capture.journey();
    const stored = JSON.parse(adsDenied.sessionStorage.getItem(`fv_landing_${TOKEN}`));
    expect(stored.params).toEqual({ utm_source: "meta" });

    // A copy another build stored is cleaned when it is read.
    const old = page({ url: "https://www.frontandcenter.com/x" });
    old.sessionStorage.setItem(
      `fv_landing_${TOKEN}`,
      JSON.stringify({
        host: "www.frontandcenter.com",
        origin: "https://www.frontandcenter.com",
        path: "/account/jane@example.com",
        params: { utm_source: "meta", utm_campaign: "jane@example.com", email: "a@b.com" },
      }),
    );
    const posts = stubFetch();
    const capture2 = createCustomerCapture(config(), { surface: "embed_checkout", win: old });
    await capture2.capture("checkout_started", { offer_key: "sample_door" });
    expect(posts[0]!.body.properties.landing_path).toBe("/account/:token");
    expect(JSON.stringify(posts[0]!.body)).not.toContain("example.com");

    // A stored path with a query, or another origin, is never used as is.
    for (const stored of [
      { origin: "https://www.frontandcenter.com", host: "evil.example", path: "/?p=4155550100", params: {} },
      { origin: "https://evil.example", host: "evil.example", path: "/x", params: {} },
    ]) {
      const win = page({ url: "https://www.frontandcenter.com/start" });
      win.sessionStorage.setItem(`fv_landing_${TOKEN}`, JSON.stringify(stored));
      const sent = stubFetch();
      await createCustomerCapture(config(), { surface: "embed_checkout", win }).capture("checkout_started");
      const raw = JSON.stringify(sent[0]!.body);
      expect(raw).not.toContain("4155550100");
      expect(raw).not.toContain("evil.example");
      expect(sent[0]!.body.properties.landing_host).toBe("www.frontandcenter.com");
    }

    // A double slash is a path here, never another host.
    const win = page({ url: "https://www.frontandcenter.com/cart" });
    win.sessionStorage.setItem(
      `fv_landing_${TOKEN}`,
      JSON.stringify({
        origin: "https://www.frontandcenter.com",
        host: "www.frontandcenter.com",
        path: "//promo/sale",
        params: { utm_source: "meta" },
      }),
    );
    const sent = stubFetch();
    await createCustomerCapture(config(), { surface: "embed_checkout", win }).capture("checkout_started");
    expect(sent[0]!.body.properties).toMatchObject({ landing_path: "//promo/sale", utm_source: "meta" });

    const badClickId = page({ url: "https://www.frontandcenter.com/x?utm_source=meta&fbclid=jane@example.com" });
    await createCustomerCapture(config(), { surface: "embed_checkout", win: badClickId }).journey();
    expect(JSON.parse(badClickId.sessionStorage.getItem(`fv_landing_${TOKEN}`)).params).toEqual({ utm_source: "meta" });

    const adsGranted = page({ url });
    await createCustomerCapture(config(), { surface: "embed_checkout", win: adsGranted }).journey();
    expect(JSON.parse(adsGranted.sessionStorage.getItem(`fv_landing_${TOKEN}`)).params).toEqual({
      utm_source: "meta",
      fbclid: "IwAR0abc",
    });
  });
});

describe("the consent answer of an event", () => {
  /** A TCF manager that answers after `ms` with the given analytics decision. */
  const slowTcf = (state: { analytics: boolean; ms: number }) => ({
    __tcfapi: (_c: string, _v: number, cb: (d: unknown, ok: boolean) => void) =>
      setTimeout(
        () => cb({ gdprApplies: true, purpose: { consents: { 1: true, 8: state.analytics } } }, true),
        state.ms,
      ),
  });

  it("uses the last grant at once, so a slow consent manager never holds the redirect", async () => {
    const posts = stubFetch();
    const state = { analytics: true, ms: 50 };
    const capture = createCustomerCapture(config(), { surface: "embed_checkout", win: page(slowTcf(state)) });
    await capture.journey();
    state.ms = 400;
    const started = Date.now();
    await capture.capture("checkout_redirected", { offer_key: "sample_door" });
    expect(Date.now() - started).toBeLessThan(200);
    expect(posts.map((p) => p.body.event)).toEqual(["checkout_redirected"]);
  });

  it("checkout_started always asks again, and a PostHog opt-out stops a cached redirect event", async () => {
    const posts = stubFetch();
    const state = { analytics: true, ms: 10 };
    const win = page(slowTcf(state));
    const capture = createCustomerCapture(config(), { surface: "embed_checkout", win });
    await capture.journey();
    state.analytics = false;
    await capture.capture("checkout_started", { offer_key: "sample_door" });
    expect(posts).toHaveLength(0);
    state.analytics = true;
    await capture.journey();
    win.posthog = { has_opted_out_capturing: () => true };
    await capture.capture("checkout_redirected", { offer_key: "sample_door" });
    expect(posts).toHaveLength(0);
  });

  it("a TCF grant is not overruled by Consent Mode on the redirect, as on every other event", async () => {
    const posts = stubFetch();
    const state = { analytics: true, ms: 10 };
    const win = page({ ...slowTcf(state), dataLayer: [["consent", "default", { analytics_storage: "denied" }]] });
    const capture = createCustomerCapture(config(), { surface: "embed_checkout", win });
    await capture.journey();
    await capture.capture("checkout_redirected", { offer_key: "sample_door" });
    expect(posts.map((p) => p.body.event)).toEqual(["checkout_redirected"]);
  });

  it("re-reads Consent Mode on the redirect when TCF did not decide (gdprApplies false)", async () => {
    const posts = stubFetch();
    const win = page({
      __tcfapi: (_c: string, _v: number, cb: (d: unknown, ok: boolean) => void) => cb({ gdprApplies: false }, true),
      dataLayer: [["consent", "default", { analytics_storage: "granted" }]],
    });
    const capture = createCustomerCapture(config(), { surface: "embed_checkout", win });
    await capture.journey();
    win.dataLayer.push(["consent", "update", { analytics_storage: "denied" }]);
    await capture.capture("checkout_redirected", { offer_key: "sample_door" });
    expect(posts).toHaveLength(0);
  });

  it("asks again after a denial: the consent manager may not have been ready", async () => {
    const posts = stubFetch();
    const state = { analytics: false, ms: 10 };
    const capture = createCustomerCapture(config(), { surface: "embed_checkout", win: page(slowTcf(state)) });
    await capture.journey();
    state.analytics = true;
    await capture.capture("checkout_started", { offer_key: "sample_door" });
    expect(posts.map((p) => p.body.event)).toEqual(["checkout_started"]);
  });
});
