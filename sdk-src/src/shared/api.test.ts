import { describe, expect, it } from "vitest";
import { toCreateFormLinkBody } from "./api.js";
import type { FormLinkPayload } from "./types.js";

const payload: FormLinkPayload = {
  formId: "e0acf222-ff71-4def-ba56-2c98e2199260~ZYBNBK53",
  entityId: "+13125550100",
  phoneNumber: "+13125550100",
  utmSource: "embed-button",
  preData: { first_name: "Robin" },
  embedId: "ZYBNBK53",
  campaignId: "f8354ecf-00f6-4c8b-8c30-3781453e373c",
  campaignSlug: undefined,
  utm: { source: "embed-button", medium: "embed-button", campaign: undefined },
  metadata: { pageUrl: "https://example.test/quote/" },
};

describe("toCreateFormLinkBody", () => {
  it("sends the embed id and the fetched form id untouched", () => {
    const body = toCreateFormLinkBody(payload);
    expect(body.embedId).toBe("ZYBNBK53");
    expect(body.formId).toBe(payload.formId);
    expect(body.campaignId).toBe(payload.campaignId);
    expect(body.preData).toEqual({ first_name: "Robin" });
    expect(body.metadata).toEqual({ pageUrl: "https://example.test/quote/" });
  });

  it("drops utm keys the page did not carry instead of sending undefined", () => {
    const body = toCreateFormLinkBody(payload);
    expect(body.utm).toEqual({ source: "embed-button", medium: "embed-button" });
    expect(Object.keys(body.utm ?? {})).not.toContain("campaign");
  });

  it("keeps sendSMS false for the coupon flow and omits it otherwise", () => {
    expect(toCreateFormLinkBody({ ...payload, sendSMS: false }).sendSMS).toBe(false);
    expect(toCreateFormLinkBody(payload).sendSMS).toBeUndefined();
  });

  it("passes sendReminderSMS through only when set", () => {
    expect(toCreateFormLinkBody({ ...payload, sendReminderSMS: false }).sendReminderSMS).toBe(false);
    expect(toCreateFormLinkBody(payload).sendReminderSMS).toBeUndefined();
  });
});
