import * as v from "valibot";

export const colorsSchema = v.object({
  button: v.optional(v.string()),
  buttonText: v.optional(v.string()),
  logo: v.optional(v.string()),
  logoIcon: v.optional(v.string()),
  label: v.optional(v.string()),
  /** Visualizer dialog only. */
  background: v.optional(v.string()),
  foreground: v.optional(v.string()),
  accent: v.optional(v.string()),
  muted: v.optional(v.string()),
  mutedForeground: v.optional(v.string()),
  border: v.optional(v.string()),
});

export const utmSchema = v.object({
  source: v.optional(v.string()),
  medium: v.optional(v.string()),
  campaign: v.optional(v.string()),
  content: v.optional(v.string()),
  term: v.optional(v.string()),
});

export const callRailAttributionSchema = v.object({
  enabled: v.boolean(),
});

export const attributionSchema = v.object({
  campaignId: v.optional(v.string()),
  campaignSlug: v.optional(v.string()),
  utm: v.optional(utmSchema),
  passQueryParams: v.optional(v.boolean()),
  callrail: v.optional(callRailAttributionSchema),
  /**
   * Attribution the host page knows but the URL doesn't carry — Meta CAPI
   * dedup ids, first-party cookie values, which embed instance converted.
   * Merged over anything picked up from query params and sent with the
   * submission, so it lands in the lead record.
   */
  metadata: v.optional(v.record(v.string(), v.string())),
});

export const baseOptionsSchema = v.object({
  formId: v.pipe(v.string(), v.minLength(1)),
  locale: v.optional(v.string()),
  attribution: v.optional(attributionSchema),
  /**
   * Answers to prefill, keyed by form field name. Sent as `preData` with the
   * submission and added to the form URL. Do not merge it with
   * `attribution.metadata`: tracking keys must not reach the form fields.
   */
  prefill: v.optional(v.record(v.string(), v.string())),
  /** Open the form in a new tab on mobile. Defaults to inline=true, modal=false. */
  mobileNewTab: v.optional(v.boolean()),
  /**
   * Retarget the API to a local origin instead of the baked beta/prod URL.
   * `true` → local web proxy (http://localhost:3000) with logo from
   * http://localhost:5001. A string sets a custom origin used for both.
   * The opaque proxy paths (/api/fs|fl|fr|fi) are unchanged.
   */
  dev: v.optional(v.union([v.boolean(), v.string()])),
  /**
   * Preview mode for builders. When true, no data is sent to the server:
   * submissions invoke `onPreviewSubmit` with the payload and the UI advances
   * as if it succeeded; impression/click tracking is suppressed.
   */
  preview: v.optional(v.boolean()),
});

export const buttonAppearanceSchema = v.object({
  text: v.optional(v.string()),
  label: v.optional(v.string()),
  colors: v.optional(colorsSchema),
  glass: v.optional(v.boolean()),
  width: v.optional(v.picklist(["auto", "full"])),
  size: v.optional(v.picklist(["sm", "md", "lg"])),
  height: v.optional(v.pipe(v.number(), v.minValue(0))),
  fontSize: v.optional(v.pipe(v.number(), v.minValue(0))),
  borderRadius: v.optional(v.pipe(v.number(), v.minValue(0))),
  buttonBorder: v.optional(v.string()),
  variant: v.optional(v.picklist(["default", "primary", "outline"])),
});

export const inlineOptionsSchema = v.object({
  ...baseOptionsSchema.entries,
  ...buttonAppearanceSchema.entries,
  inputBorder: v.optional(v.string()),
});

export const modalOptionsSchema = v.object({
  ...baseOptionsSchema.entries,
  ...buttonAppearanceSchema.entries,
  id: v.optional(v.string()),
});

/**
 * On mobile, create the form-link without an SMS and redirect straight to the
 * form instead. Defaults to `true`. Set `false` to keep the SMS flow on mobile.
 */
const mobileRedirectSchema = v.optional(v.boolean());

export const contactOptionsSchema = v.object({
  ...baseOptionsSchema.entries,
  id: v.optional(v.string()),
  mobileRedirect: mobileRedirectSchema,
});

export const contentOptionsSchema = v.object({
  ...baseOptionsSchema.entries,
  id: v.optional(v.string()),
  mobileRedirect: mobileRedirectSchema,
});

export const visualizerOptionsSchema = v.object({
  ...baseOptionsSchema.entries,
  ...buttonAppearanceSchema.entries,
  id: v.optional(v.string()),
  /** Font families the host page already loads. The dialog loads no fonts. */
  fontFamily: v.optional(v.string()),
  displayFontFamily: v.optional(v.string()),
});
