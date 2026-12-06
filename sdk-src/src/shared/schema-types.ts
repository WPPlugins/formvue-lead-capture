import type * as v from "valibot";
import type { inlineOptionsSchema, modalOptionsSchema, contactOptionsSchema, contentOptionsSchema, visualizerOptionsSchema } from "./schema.js";
import type { FormEmbedConfig, FormLinkPayload } from "./types.js";

export type InlineOptionsInput = v.InferInput<typeof inlineOptionsSchema>;
export type ModalOptionsInput = v.InferInput<typeof modalOptionsSchema>;
export type ContactOptionsInput = v.InferInput<typeof contactOptionsSchema>;
export type ContentOptionsInput = v.InferInput<typeof contentOptionsSchema>;
export type VisualizerOptionsInput = v.InferInput<typeof visualizerOptionsSchema>;

interface BaseCallbacks {
  /** @internal Platform identifier — set by adapters, not by users */
  _platform?: string;
  /**
   * @internal Builder preview only. When provided, the form-embed config that
   * would normally be fetched from the server (theme, screens, logo, text,
   * consent) is taken from this object instead, short-circuiting the network
   * request. Not for production — in real embeds this comes from the server.
   * Ignored by the inline mode, which has no server-driven config.
   */
  _formConfig?: FormEmbedConfig;
  onSubmit?: (phone: string) => void;
  onSuccess?: (data: FormLinkResponse) => void;
  onError?: (error: Error) => void;
  /**
   * Preview-mode callback. Fires instead of the network submit when `preview`
   * is enabled, receiving the full payload that would have been sent.
   */
  onPreviewSubmit?: (payload: FormLinkPayload) => void;
}

export interface FormVueInlineOptions extends InlineOptionsInput, BaseCallbacks {}

export interface FormVueModalOptions extends ModalOptionsInput, BaseCallbacks {}

export interface FormVueContactOptions extends ContactOptionsInput, BaseCallbacks {}

export interface FormVueContentOptions extends ContentOptionsInput, BaseCallbacks {}

/** The checkout embed takes the contact embed's options (it never redirects on mobile). */
export interface FormVueCheckoutOptions extends Omit<ContactOptionsInput, "mobileRedirect">, BaseCallbacks {}

export interface FormVueVisualizerOptions extends VisualizerOptionsInput, BaseCallbacks {}

export interface FormLinkResponse {
  id: string;
  [key: string]: unknown;
}
