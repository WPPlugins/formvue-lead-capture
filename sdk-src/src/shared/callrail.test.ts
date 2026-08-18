// @vitest-environment happy-dom

import * as v from "valibot";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  captureCallRail,
  collectCallRailContact,
  prepareCallRailCapture,
  type PreparedCallRailCapture,
} from "./callrail.js";
import { inlineOptionsSchema } from "./schema.js";
import type { FormEmbedField } from "./types.js";

type WindowWithCallRail = Window & {
  CallTrk?: {
    captureForm(form: HTMLFormElement, callback: () => void): void;
  };
};

function setCallRail(
  captureForm:
    | ((form: HTMLFormElement, callback: () => void) => void)
    | undefined,
): void {
  const callRailWindow = window as WindowWithCallRail;
  if (captureForm) {
    callRailWindow.CallTrk = { captureForm };
  } else {
    delete callRailWindow.CallTrk;
  }
}

function makeCapture(captureId: string): PreparedCallRailCapture {
  return {
    captureId,
    contact: {
      name: "Ada Lovelace",
      phone: "+15551234567",
      email: "ada@example.com",
    },
    metadata: {
      schemaVersion: 1,
      captureId,
      status: "pending",
    },
  };
}

afterEach(() => {
  setCallRail(undefined);
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("prepareCallRailCapture", () => {
  it("creates the versioned backend correlation metadata when enabled", () => {
    const capture = prepareCallRailCapture(
      { enabled: true },
      { phone: " +15551234567 " },
    );

    expect(capture?.captureId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(capture?.contact.phone).toBe("+15551234567");
    expect(capture?.metadata).toEqual({
      schemaVersion: 1,
      captureId: capture?.captureId,
      status: "pending",
    });
  });

  it("does nothing unless enabled with a real contact value", () => {
    expect(prepareCallRailCapture(undefined, { phone: "+15551234567" })).toBeNull();
    expect(prepareCallRailCapture({ enabled: true }, {})).toBeNull();
  });

  it("returns null instead of breaking FormVue when Web Crypto is unavailable or throws", () => {
    vi.stubGlobal("crypto", undefined);
    expect(
      prepareCallRailCapture(
        { enabled: true },
        { phone: "+15551234567" },
      ),
    ).toBeNull();

    vi.stubGlobal("crypto", {
      randomUUID: () => {
        throw new Error("blocked");
      },
    });
    expect(
      prepareCallRailCapture(
        { enabled: true },
        { phone: "+15551234567" },
      ),
    ).toBeNull();
  });

  it("accepts the public attribution.callrail option", () => {
    const result = v.safeParse(inlineOptionsSchema, {
      formId: "form-id",
      attribution: { callrail: { enabled: true } },
    });

    expect(result.success).toBe(true);
  });
});

describe("collectCallRailContact", () => {
  it("prefers combined person names and ignores unrelated fields ending in Name", () => {
    const fields: FormEmbedField[] = [
      {
        name: "projectName",
        label: "Project name",
        type: "text",
        width: "full",
        required: true,
      },
      {
        name: "name",
        label: "Your name",
        type: "text",
        width: "full",
        required: false,
      },
      {
        name: "firstName",
        label: "First name",
        type: "text",
        width: "half",
        required: true,
      },
      {
        name: "last_name",
        label: "Last name",
        type: "text",
        width: "half",
        required: true,
      },
      {
        name: "emailAddress",
        label: "Email",
        type: "email",
        width: "full",
        required: true,
      },
      {
        name: "streetName",
        label: "Street name",
        type: "text",
        width: "full",
        required: false,
      },
      {
        name: "petName",
        label: "Pet name",
        type: "text",
        width: "full",
        required: false,
      },
    ];

    expect(
      collectCallRailContact(
        {
          projectName: "Kitchen remodel",
          name: "Generic Person",
          firstName: "Ada",
          last_name: "Lovelace",
          emailAddress: "ada@example.com",
          streetName: "Main",
          petName: "Byron",
        },
        fields,
        "+15551234567",
      ),
    ).toEqual({
      name: "Ada Lovelace",
      phone: "+15551234567",
      email: "ada@example.com",
    });
  });

  it("does not treat project, street, or pet names as a person name", () => {
    const fields: FormEmbedField[] = [
      {
        name: "projectName",
        label: "Project name",
        type: "text",
        width: "full",
        required: true,
      },
      {
        name: "streetName",
        label: "Street name",
        type: "text",
        width: "full",
        required: true,
      },
      {
        name: "petName",
        label: "Pet name",
        type: "text",
        width: "full",
        required: true,
      },
    ];

    expect(
      collectCallRailContact(
        {
          projectName: "Kitchen remodel",
          streetName: "Main",
          petName: "Byron",
        },
        fields,
      ),
    ).toEqual({
      name: undefined,
      phone: undefined,
      email: undefined,
    });
  });
});

describe("captureCallRail", () => {
  it("captures a temporary standard form and removes it after completion", async () => {
    const capture = makeCapture("233a1cf0-2933-4efb-8fe8-f3776532d35a");
    setCallRail((form, callback) => {
      expect(form.parentElement).toBe(document.body);
      expect(form.method).toBe("post");
      expect(new FormData(form).get("name")).toBe("Ada Lovelace");
      expect(new FormData(form).get("phone")).toBe("+15551234567");
      expect(new FormData(form).get("email")).toBe("ada@example.com");
      expect(new FormData(form).get("formvue_capture_id")).toBe(
        capture.captureId,
      );
      callback();
    });

    await expect(captureCallRail(capture)).resolves.toBe("captured");
    expect(
      document.querySelector("[data-formvue-callrail-capture]"),
    ).toBeNull();
  });

  it("prevents duplicate capture for the same correlation id", async () => {
    const capture = makeCapture("8850d2b2-d4df-494a-b8ee-c5271e71e436");
    const captureForm = vi.fn((_form: HTMLFormElement, callback: () => void) =>
      callback(),
    );
    setCallRail(captureForm);

    await expect(captureCallRail(capture)).resolves.toBe("captured");
    await expect(captureCallRail(capture)).resolves.toBe("duplicate");
    expect(captureForm).toHaveBeenCalledTimes(1);
  });

  it("resolves unavailable within the deadline when CallRail is absent", async () => {
    vi.useFakeTimers();
    const capture = makeCapture("03ec53a6-1c20-49ae-8450-51fccd25b2d6");

    const result = captureCallRail(capture, { timeoutMs: 50 });
    await vi.advanceTimersByTimeAsync(50);

    await expect(result).resolves.toBe("unavailable");
    expect(document.body.children).toHaveLength(0);
  });

  it("captures when CallRail becomes ready before the total deadline", async () => {
    vi.useFakeTimers();
    const capture = makeCapture("d25c394d-8948-47f8-9ac2-99e9ae052c09");
    const captureForm = vi.fn(
      (_form: HTMLFormElement, callback: () => void) => callback(),
    );

    const result = captureCallRail(capture, { timeoutMs: 100 });
    await vi.advanceTimersByTimeAsync(40);
    setCallRail(captureForm);
    await vi.advanceTimersByTimeAsync(10);

    await expect(result).resolves.toBe("captured");
    expect(captureForm).toHaveBeenCalledTimes(1);
    expect(document.body.children).toHaveLength(0);
  });

  it("bounds the wait and cleans up when CallRail never calls back", async () => {
    vi.useFakeTimers();
    const capture = makeCapture("5bd30a0a-36df-48cf-8b6e-05c2baad4ec5");
    setCallRail(() => undefined);

    const result = captureCallRail(capture, { timeoutMs: 25 });
    await vi.advanceTimersByTimeAsync(25);

    await expect(result).resolves.toBe("timeout");
    expect(document.body.children).toHaveLength(0);
  });

  it("contains CallRail exceptions and removes the temporary form", async () => {
    const capture = makeCapture("db7f842d-8c81-40b5-b1c0-23ef20bc1a86");
    setCallRail(() => {
      throw new Error("blocked");
    });

    await expect(captureCallRail(capture)).resolves.toBe("error");
    expect(document.body.children).toHaveLength(0);
  });
});
