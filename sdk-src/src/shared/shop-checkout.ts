import type { AddressComponents } from "./address-search.js";
import type { ResolvedUtm } from "./types.js";
import type { ShopCheckoutBody } from "./revenue-api.js";

/**
 * What the success screen needs to ask Revenue for a shop checkout link: the
 * submission as the visitor gave it, kept after a successful submit. Built
 * once per submit; null when the submit cannot place a shop order (no email,
 * no picked address, or not a US address) — then no CTA is shown.
 */
export interface ShopCheckoutContext {
  embedApiUrl: string;
  /** As the embed holds it (`<formId>~<embedId>`); the Worker splits it. */
  formId: string;
  /** Everything but the offer key and the door style, which the CTA adds. */
  request: Omit<ShopCheckoutBody, "offer" | "choice">;
}

export const US_ZIP = /^\d{5}(-\d{4})?$/;
const STATE = /^[A-Za-z]{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface SnapshotInput {
  embedApiUrl: string;
  formId: string;
  email: unknown;
  name?: string;
  phone?: string | null;
  address: { components: AddressComponents; unit?: string } | null;
  utm: ResolvedUtm;
  formLinkId?: string;
}

const clip = (value: string | undefined | null, max = 200) => {
  const text = (value ?? "").trim();
  return text ? text.slice(0, max) : undefined;
};

export function buildShopCheckoutContext(input: SnapshotInput): ShopCheckoutContext | null {
  const email = typeof input.email === "string" ? input.email.trim() : "";
  if (!email || !EMAIL.test(email) || email.length > 200) return null;
  const parts = input.address?.components;
  if (!parts) return null;
  const state = parts.state.trim();
  const postalCode = parts.zip_code.trim();
  // The address search also returns Canadian picks with a 2-letter province;
  // the ZIP is what proves a US address (Revenue refuses anything else).
  if (!STATE.test(state) || !US_ZIP.test(postalCode)) return null;

  const contact: ShopCheckoutBody["contact"] = { email };
  const name = clip(input.name);
  if (name) contact.name = name;
  const phone = clip(input.phone, 40);
  if (phone) contact.phone = phone;

  const shippingAddress: ShopCheckoutBody["shippingAddress"] = {
    line1: parts.primary_line.trim(),
    city: parts.city.trim(),
    state: state.toUpperCase(),
    postalCode,
    country: "US",
  };
  const line2 = clip(input.address?.unit);
  if (line2) shippingAddress.line2 = line2;

  const utm: NonNullable<ShopCheckoutBody["utm"]> = {};
  for (const key of ["source", "medium", "campaign", "term", "content"] as const) {
    const value = clip(input.utm[key]);
    if (value) utm[key] = value;
  }

  const request: ShopCheckoutContext["request"] = { contact, shippingAddress };
  if (input.formLinkId) request.formLinkId = input.formLinkId;
  if (Object.keys(utm).length > 0) request.utm = utm;
  return { embedApiUrl: input.embedApiUrl, formId: input.formId, request };
}

/**
 * Why this submission cannot place a shop order, checked BEFORE the form link
 * is created: the visitor fixes it on the form instead of after the fact.
 */
export function checkoutInputIssue(input: {
  email: unknown;
  address: { components: AddressComponents } | null;
}): string | null {
  // The same rules as buildShopCheckoutContext: a submission that passes here
  // always yields a checkout context after the form link exists.
  const email = typeof input.email === "string" ? input.email.trim() : "";
  if (!email || !EMAIL.test(email) || email.length > 200) return "Enter a valid email address.";
  const parts = input.address?.components;
  if (!parts) return "Pick your address from the suggestions.";
  if (!STATE.test(parts.state.trim()) || !US_ZIP.test(parts.zip_code.trim())) {
    return "We can only ship to addresses in the United States.";
  }
  return null;
}
