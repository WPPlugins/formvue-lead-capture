// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createProjectPoller, createQrController, createVisibleTimer } from "./controllers.js";
import type { HandoffLink } from "./api.js";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  setVisibility("visible");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createQrController", () => {
  function link(n: number, expiresAt: number): HandoffLink {
    return { url: `https://v.test/front-center?handoff=g${n}&brand=rekast`, expiresAt };
  }

  it("takes a new one-use grant every time it starts", async () => {
    let n = 0;
    const fetchLink = vi.fn(async () => link(++n, Date.now() + 600_000));
    const a = createQrController({ fetchLink, onLink: vi.fn(), onError: vi.fn() });
    await a.start();
    a.stop();

    const second = vi.fn();
    const b = createQrController({ fetchLink, onLink: second, onError: vi.fn() });
    await b.start();
    b.stop();

    expect(fetchLink).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringContaining("handoff=g2") }));
  });

  it("backs off when a fast device clock makes every link look expired", async () => {
    let n = 0;
    const fetchLink = vi.fn(async () => link(++n, Date.now() + 600_000));
    const skewed = () => Date.now() + 3_600_000;
    const qr = createQrController({ fetchLink, onLink: vi.fn(), onError: vi.fn(), now: skewed });
    await qr.start();

    await vi.advanceTimersByTimeAsync(29_000);
    expect(fetchLink).toHaveBeenCalledTimes(1);
    // 30 s, then 60 s, then 120 s after each refresh.
    await vi.advanceTimersByTimeAsync(300_000 - 29_000);
    expect(fetchLink).toHaveBeenCalledTimes(4);
    qr.stop();
  });

  it("refreshes at expiry while visible", async () => {
    let n = 0;
    const fetchLink = vi.fn(async () => link(++n, Date.now() + 600_000));
    const onLink = vi.fn();
    const qr = createQrController({ fetchLink, onLink, onError: vi.fn() });
    await qr.start();
    expect(fetchLink).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(594_000);
    expect(fetchLink).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(fetchLink).toHaveBeenCalledTimes(2);
    expect(onLink).toHaveBeenLastCalledWith(expect.objectContaining({ url: expect.stringContaining("handoff=g2") }));
    qr.stop();
  });

  it("waits until the page is visible again to refresh an expired link", async () => {
    let n = 0;
    const fetchLink = vi.fn(async () => link(++n, Date.now() + 600_000));
    const qr = createQrController({ fetchLink, onLink: vi.fn(), onError: vi.fn() });
    await qr.start();

    setVisibility("hidden");
    await vi.advanceTimersByTimeAsync(700_000);
    expect(fetchLink).toHaveBeenCalledTimes(1);

    setVisibility("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchLink).toHaveBeenCalledTimes(2);
    qr.stop();
  });

  it("does not refresh after stop", async () => {
    const fetchLink = vi.fn(async () => link(1, Date.now() + 10_000));
    const qr = createQrController({ fetchLink, onLink: vi.fn(), onError: vi.fn() });
    await qr.start();
    qr.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchLink).toHaveBeenCalledOnce();
  });
});

describe("createProjectPoller", () => {
  it("counts consecutive failures and resets the count after a success", async () => {
    const fetchProject = vi
      .fn()
      .mockRejectedValueOnce(new Error("a"))
      .mockRejectedValueOnce(new Error("b"))
      .mockResolvedValueOnce({})
      .mockRejectedValue(new Error("c"));
    const onError = vi.fn();
    const poller = createProjectPoller({ fetchProject, onMatch: vi.fn(), onError, intervalMs: 2_500 });
    poller.start();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onError.mock.calls.map(([, failures]) => failures)).toEqual([1, 2, 1]);
    poller.stop();
  });

  it("never overlaps requests while one is in flight", async () => {
    let resolve: (value: object) => void = () => {};
    const fetchProject = vi.fn(() => new Promise<object>((r) => { resolve = r; }));
    const poller = createProjectPoller({ fetchProject, onMatch: vi.fn(), onError: vi.fn(), intervalMs: 2_500 });
    poller.start();

    await vi.advanceTimersByTimeAsync(2_500);
    expect(fetchProject).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchProject).toHaveBeenCalledTimes(1);

    resolve({});
    await vi.advanceTimersByTimeAsync(2_500);
    expect(fetchProject).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it("stops once the project has a photo", async () => {
    const fetchProject = vi
      .fn()
      .mockResolvedValueOnce({})
      .mockResolvedValue({ photo: { id: "p1" } });
    const onPhoto = vi.fn();
    const poller = createProjectPoller({ fetchProject, onMatch: onPhoto, onError: vi.fn(), intervalMs: 2_500 });
    poller.start();

    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchProject).toHaveBeenCalledTimes(2);
    expect(onPhoto).toHaveBeenCalledOnce();
  });

  it("skips ticks while the page is hidden", async () => {
    const fetchProject = vi.fn(async () => ({}));
    const poller = createProjectPoller({ fetchProject, onMatch: vi.fn(), onError: vi.fn(), intervalMs: 2_500 });
    poller.start();
    setVisibility("hidden");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchProject).not.toHaveBeenCalled();
    poller.stop();
  });
});

describe("createVisibleTimer", () => {
  it("counts only visible time", async () => {
    const onExpire = vi.fn();
    createVisibleTimer({ ms: 240_000, onExpire, now: () => Date.now() });
    await vi.advanceTimersByTimeAsync(100_000);
    setVisibility("hidden");
    await vi.advanceTimersByTimeAsync(600_000);
    expect(onExpire).not.toHaveBeenCalled();
    setVisibility("visible");
    await vi.advanceTimersByTimeAsync(139_000);
    expect(onExpire).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(onExpire).toHaveBeenCalledOnce();
  });

  it("does not fire after stop", async () => {
    const onExpire = vi.fn();
    const timer = createVisibleTimer({ ms: 1_000, onExpire });
    timer.stop();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onExpire).not.toHaveBeenCalled();
  });
});

describe("createProjectPoller until", () => {
  it("stops on the predicate instead of the photo", async () => {
    const fetchProject = vi.fn().mockResolvedValueOnce({ photo: {} }).mockResolvedValue({ photo: {}, done: true });
    const onMatch = vi.fn();
    const poller = createProjectPoller({ fetchProject, until: (p) => p.done === true, onMatch, onError: vi.fn(), intervalMs: 2_500 });
    poller.start();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchProject).toHaveBeenCalledTimes(2);
    expect(onMatch).toHaveBeenCalledWith({ photo: {}, done: true });
  });
});
