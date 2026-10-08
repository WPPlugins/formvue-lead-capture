import type { FormLinkResponse } from "./schema-types.js";

export interface EmbedContext {
  platform: string;
  hostname: string;
  pageUrl: string;
  pageTitle: string;
  referrer: string;
  screenWidth: number;
}

export interface ResolvedUtm {
  source: string;
  medium: string;
  campaign?: string;
  content?: string;
  term?: string;
}

export interface ResolvedCallRailAttribution {
  enabled: true;
}

export interface ResolvedAttribution {
  campaignId?: string;
  campaignSlug?: string;
  utm: ResolvedUtm;
  metadata: Record<string, string>;
  callrail?: ResolvedCallRailAttribution;
}

export interface BaseConfig {
  formId: string;
  embedApiUrl: string;
  shareUrl: string;
  logoUrl: string;
  locale: string;
  embed: EmbedContext;
  attribution: ResolvedAttribution;
  /** Answers keyed by form field name; sent as `preData`. */
  prefill: Record<string, string>;
  /** Whether the mobile form link opens in a new tab. Undefined = per-mode default. */
  mobileNewTab?: boolean;
  /** @internal Builder preview — short-circuits the server form-embed fetch. */
  _formConfig?: FormEmbedConfig;
  /** When true, submissions are not sent to the server; `onPreviewSubmit` fires instead. */
  preview?: boolean;
  onSubmit?: (phone: string) => void;
  onSuccess?: (data: FormLinkResponse) => void;
  onError?: (error: Error) => void;
  onPreviewSubmit?: (payload: FormLinkPayload) => void;
}

export interface InlineConfig extends BaseConfig {
  text: string;
  label: string;
  glass: boolean;
  width: "auto" | "full";
  height: number;
  fontSize: number;
  borderRadius: number;
  logoSize: number;
  inputBorder: string;
  buttonBorder: string;
  variant: "default" | "primary" | "outline";
  colors: {
    button: string;
    buttonText: string;
    logo: string;
    logoIcon: string;
    label: string;
  };
}

export interface TriggerConfig {
  text: string;
  label: string;
  glass: boolean;
  width: "auto" | "full";
  height: number;
  fontSize: number;
  borderRadius: number;
  logoSize: number;
  buttonBorder: string;
  variant: "default" | "primary" | "outline";
  colors: {
    button: string;
    buttonText: string;
    logo: string;
    logoIcon: string;
    label: string;
  };
}

export interface ModalConfig extends BaseConfig {
  id: string;
  trigger: TriggerConfig;
}

export interface ContactConfig extends BaseConfig {
  id: string;
  /** On mobile, redirect to the form instead of sending the SMS. Default true. */
  mobileRedirect: boolean;
}

export interface ContentConfig extends BaseConfig {
  id: string;
  /** On mobile, redirect to the form instead of sending the SMS. Default true. */
  mobileRedirect: boolean;
}

export interface ValidationResult {
  isValid: boolean;
  formatted: string | null;
}

export interface FormLinkPayload {
  formId: string;
  entityId: string;
  phoneNumber: string;
  utmSource: string;
  preData?: Record<string, unknown>;
  /** Short id of the embed the link was requested from. */
  embedId?: string;
  campaignId?: string;
  campaignSlug?: string;
  utm: ResolvedUtm;
  metadata: Record<string, unknown>;
  /** When false, the backend creates the form-link without sending the SMS. */
  sendSMS?: boolean;
}

export type FormEmbedFieldType =
  | "text"
  | "email"
  | "phone"
  | "number"
  | "textarea"
  | "select"
  | "radio"
  | "checkbox"
  | "address";

export interface FieldOption {
  label: string;
  value: string;
}

export interface FormEmbedField {
  name: string;
  type: FormEmbedFieldType;
  label: string;
  width: "full" | "half";
  required: boolean;
  placeholder?: string;
  description?: string;
  errorMessage?: string;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  defaultValue?: number;
  options?: FieldOption[];
}

export interface FormEmbedScreen {
  id: string;
  name?: string | null;
  config: {
    type: "question";
    field: FormEmbedField;
  };
}

export interface FormEmbedEdge {
  id: string;
  sourceScreenId: string;
  targetScreenId: string;
  /** json-rules-engine `all`/`any` condition on answers by field name. Null = default edge. */
  condition?: Record<string, unknown> | null;
  priority: number;
  /** `"skip"` edges back the widget's skip button; they never route answers. */
  label?: string | null;
}

/** The branching graph of a graph-mode form. Absent for linear forms. */
export interface FormEmbedNavigation {
  entryScreenId: string;
  edges: FormEmbedEdge[];
}

export interface CustomThemeColors {
  primary?: string;
  "primary-foreground"?: string;
  background?: string;
  foreground?: string;
  border?: string;
  input?: string;
  muted?: string;
  "muted-foreground"?: string;
  accent?: string;
  "accent-foreground"?: string;
  card?: string;
  "card-foreground"?: string;
  ring?: string;
  destructive?: string;
}

export interface CustomTheme {
  colors?: CustomThemeColors;
  radius?: string;
  fontFamily?: string;
}

export interface FormEmbedLogo {
  id: string;
  path: string;
  entityId: string;
}

export interface CouponTextConfig {
  headline?: string;
  offer?: string;
  ctaLabel?: string;
  subtext?: string;
}

export interface FormEmbedTextConfig {
  title?: string;
  description?: string;
  showHeader?: boolean;
  showSubheader?: boolean;
  coupon?: CouponTextConfig;
}

export interface FormEmbedConfig {
  /**
   * The published form's minimum address resolution (platform, form-embeds
   * `/p/{shortId}`). `street`/`building` turn on USPS verification of address
   * fields; absent (an older platform) leaves it off.
   */
  minimumAddressResolution?: "state" | "zip" | "street" | "building";
  id: string;
  name: string;
  formId: string;
  customTheme?: CustomTheme;
  screens: FormEmbedScreen[];
  /** Fields whose screen the visitor's answers don't reach are hidden. */
  navigation?: FormEmbedNavigation | null;
  logo?: FormEmbedLogo;
  optInConsentRequired?: boolean;
  optInConsent?: string;
  config?: FormEmbedTextConfig;
}
