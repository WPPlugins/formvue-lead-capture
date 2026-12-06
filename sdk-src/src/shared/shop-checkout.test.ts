import { describe, expect, it } from "vitest";

import { buildShopCheckoutContext } from "./shop-checkout.js";

const base = {
  embedApiUrl: "https://formvue.test",
  formId: "f1~ABCD1234",
  email: " jane@example.com ",
  name: "Jane Doe",
  phone: "+14155550132",
  address: {
    components: { primary_line: "70 Washington St", city: "Brooklyn", state: "ny", zip_code: "11201" },
    unit: "APT 5A",
  },
  utm: { source: "google", medium: "cpc", campaign: "bf" },
  formLinkId: "7a2b9c4d-1e3f-4a5b-8c6d-9e0f1a2b3c4d",
};

describe("buildShopCheckoutContext", () => {
  it("builds the request from the submission", () => {
    expect(buildShopCheckoutContext(base)).toEqual({
      embedApiUrl: "https://formvue.test",
      formId: "f1~ABCD1234",
      request: {
        contact: { email: "jane@example.com", name: "Jane Doe", phone: "+14155550132" },
        shippingAddress: {
          line1: "70 Washington St",
          line2: "APT 5A",
          city: "Brooklyn",
          state: "NY",
          postalCode: "11201",
          country: "US",
        },
        formLinkId: "7a2b9c4d-1e3f-4a5b-8c6d-9e0f1a2b3c4d",
        utm: { source: "google", medium: "cpc", campaign: "bf" },
      },
    });
  });

  it("is null without an email, without a picked address, or for a non-US address", () => {
    expect(buildShopCheckoutContext({ ...base, email: undefined })).toBeNull();
    expect(buildShopCheckoutContext({ ...base, email: "not-an-email" })).toBeNull();
    expect(buildShopCheckoutContext({ ...base, address: null })).toBeNull();
    const canada = { components: { primary_line: "1 King St W", city: "Toronto", state: "ON", zip_code: "M5H 1A1" } };
    expect(buildShopCheckoutContext({ ...base, address: canada })).toBeNull();
    const fullState = { components: { ...base.address.components, state: "New York" } };
    expect(buildShopCheckoutContext({ ...base, address: fullState })).toBeNull();
  });

  it("omits what the visitor did not give", () => {
    const ctx = buildShopCheckoutContext({
      ...base,
      name: "",
      phone: null,
      address: { components: base.address.components },
      utm: { source: "", medium: "" },
      formLinkId: undefined,
    });
    expect(ctx?.request).toEqual({
      contact: { email: "jane@example.com" },
      shippingAddress: { line1: "70 Washington St", city: "Brooklyn", state: "NY", postalCode: "11201", country: "US" },
    });
  });
});
