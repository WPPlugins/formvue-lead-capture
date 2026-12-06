import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ComponentChildren } from "preact";

import type { ContactConfig, FormEmbedField } from "../shared/types.js";
import type { AddressVerificationRecordMap } from "../shared/address-verification.js";
import { pickedAddressForCheckout, type AddressPick } from "../shared/address-search.js";
import { useEmbedForm } from "../shared/hooks/use-embed-form.js";
import { EmbedFormInner } from "../shared/components/embed-form-inner.js";
import { ContactSkeleton } from "../contact/contact-skeleton.js";
import {
  fetchShopOffersAnswer,
  isCatalogChoice,
  requestShopCheckout,
  type ShopCatalogPick,
  type ShopChoiceValue,
  type ShopOffer,
} from "../shared/revenue-api.js";
import { buildShopCheckoutContext, checkoutInputIssue } from "../shared/shop-checkout.js";
import {
  createCustomerCapture,
  within,
  type CustomerAnalyticsConfig,
  type CustomerCapture,
} from "../shared/customer-analytics.js";
import { validatePhoneNumber } from "../shared/validation.js";
import { isDesktop } from "../shared/detect.js";
import {
  CATALOG_MESSAGES,
  ColorMedia,
  OrderedItem,
  StyleMedia,
  TileGrid,
  catalogPickIssue,
  catalogSteps,
  colorOf,
  pickForStyle,
  settlePick,
  styleOf,
} from "./product-page.js";

/**
 * The checkout embed (form-embed type `checkout`): a form whose only job is a
 * headless shop order. Its config names the Revenue shop offer
 * (`config.offerKey`); the offer — products, the style list, shipping — lives
 * in Revenue.
 *
 * Steps in one card, local state only: **Contact** (name, email, phone, the
 * US address with its verification), then the offer's `choice` — **Style**
 * (a grid of style tiles) and **Color** (the chosen style's colours) for a
 * catalog choice, **Style** alone (label-only tiles) for a plain one, nothing
 * without a choice — and **Offer** (the price, the terms tick and the
 * action). Every step shares the header: the offer's name, the step's title,
 * a progress bar with one part per step and "Step N of M". Nothing
 * is created before the last step: its action creates the form link (the
 * lead), then asks Revenue for the shop's checkout link and sends the visitor
 * there.
 *
 * A conditional offer (`linkPriceCents` present: the discount is earned by
 * completing the form) asks on the last step how to order, as two radio
 * cards. "Record a short video" (the default) creates the link with the offer
 * marker (`_shopOffer` / `_shopChoice` in `preData`) and never orders: mobile
 * opens the form; desktop always texts the link, whatever the embed's own SMS
 * setting, and shows the "sent" state, whose smaller full-price button orders
 * with the link already made. "Skip the
 * video" creates a silent link (no SMS, no reminder) and orders at the full
 * price. The one button follows the selected card.
 */

/** Revenue's `in_progress` is retried only while its wait is this short. */
export const CHECKOUT_RETRY_MAX_WAIT_MS = 10_000;
export const CHECKOUT_RETRY_MAX_ATTEMPTS = 3;
/** The longest the order request waits for its journey (consent manager included). */
export const JOURNEY_MAX_WAIT_MS = 600;
/** The longest the redirect waits for `checkout_redirected` to leave. */
export const REDIRECT_EVENT_MAX_WAIT_MS = 300;

export const CHECKOUT_MESSAGES = {
  unavailable: "This offer isn't available right now.",
  stillPlacing: "We're still preparing your checkout. Try again in a couple of minutes.",
  alreadyOrdered: "You've already ordered this. Check your email for the order.",
  generic: "Something went wrong. Please try again.",
  checkDetails: "Please check your details and try again.",
  offerChanged: "This offer was updated. Please check your choice.",
  tooMany: "Too many attempts. Please try again later.",
  acceptTerms: "Accept the terms to continue.",
  termsChanged: "The terms were updated. Please review and accept them to continue.",
  /** Under the disabled button while the terms box is not ticked. */
  agreeHint: "Agree to the terms to continue.",
  howToOrder: "How would you like to order?",
  recordVideo: "Record a short video",
  skipVideo: "Skip the video",
  skipVideoNote: "Go straight to checkout.",
  /** The last step's button, by the selected card and how the link reaches the visitor. */
  textLink: "Text me the video link",
  openVideoForm: "Open the video form",
  continueToCheckout: "Continue to checkout",
  /** Under the phone field for a conditional offer on desktop, where the link is texted. */
  /** The smaller full-price button of the "sent" state. */
  buyNowAfterLink: "Buy now at full price",
  linkSent: "We've sent the link to your phone",
  continue: "Continue",
  back: "Back",
} as const;

export type CheckoutStep = "contact" | "style" | "color" | "offer";

/** Which button submitted: the link (discount after the form) or an order now. */
type Intent = "link" | "buy";

/** `2000` → `$20`, `1999` → `$19.99`. */
export function formatPriceCents(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

/** The conditional offer's discount: full price − link price; undefined when there is none to show. */
export function offerDiscountCents(offer: Pick<ShopOffer, "priceCents" | "linkPriceCents">): number | undefined {
  if (offer.priceCents === undefined || offer.linkPriceCents === undefined) return undefined;
  const discount = offer.priceCents - offer.linkPriceCents;
  return discount > 0 ? discount : undefined;
}

/** The video card's badge, the amount computed from the offer's prices. */
export function saveLabel(discountCents: number): string {
  return `Save ${formatPriceCents(discountCents)}`;
}

/**
 * The step an `invalid_request` sends the visitor back to, by the request
 * path Revenue names. The contact step when unknown: it holds most of what
 * the order carries. A refused colour (`choice.color`) is the Color step's;
 * any other choice refusal is the Style step's.
 */
export function stepForRefusedField(field: string | undefined): CheckoutStep {
  if (field === "choice.color") return "color";
  if (field === "choice" || field?.startsWith("choice.")) return "style";
  if (field?.startsWith("terms")) return "offer";
  return "contact";
}

interface CheckoutFormProps {
  config: ContactConfig;
  containerRef: { current: HTMLElement | null };
  /** Injected in tests; the shop's payment page opens in the same tab. */
  navigate?: (url: string) => void;
  /** Injected in tests. */
  wait?: (ms: number) => Promise<void>;
}

type Placing =
  | { state: "idle" }
  | { state: "placing" }
  /** `retry`: the same request may succeed later (Try again). */
  | { state: "error"; message: string; retry: boolean };

/** The contact step's answers, as its verified submit handed them over. */
interface ContactAnswers {
  values: Record<string, any>;
  fields: FormEmbedField[];
  picks: ReadonlyMap<string, AddressPick>;
  verification?: AddressVerificationRecordMap;
}

/** Answers worth repeating as they are: a moment later may go through. */
const RETRYABLE = new Set(["network", "unknown", "shop_unavailable", "in_progress", "rate_limited"]);
/** Answers that say this page cannot order (wrong setup, not a visitor's fault). */
const UNAVAILABLE = new Set([
  "offer_not_found",
  "origin_not_allowed",
  "bot_check_failed",
  "shop_not_connected",
  "unauthorized",
]);

/** The field types a checkout embed's form must ask for (platform enforces it too). */
const REQUIRED_FIELD_TYPES = ["email", "phone", "address"] as const;

const defaultWait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const PRIMARY = "fvc-btn fvc-primary";
const OUTLINE = "fvc-btn";

/** Stroked 24×24 icons, one path each. */
const ICONS = {
  arrow: "M5 12h14M13 6l6 6-6 6",
  lock: "M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3",
  phone: "M9 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM11 18h2",
  video: "M5 7h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM15 10.5l6-3v9l-6-3",
  check: "M5 12.5l4.5 4.5L19 7.5",
} as const;

function Icon({ name, size = 16 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

function StepError({ message }: { message: string }) {
  return <div role="alert" class="fvc-err">{message}</div>;
}

/** The card's footer line. */
function Secure() {
  return (
    <a href="https://formvue.com" target="_blank" rel="noopener" class="fvc-secure">
      <Icon name="lock" size={12} />
      <span>
        Secure · Powered by <b>FormVue</b>
      </span>
    </a>
  );
}

/** The price, big. */
function Price({ cents }: { cents: number }) {
  return (
    <span data-fv-checkout-price>
      <b>{formatPriceCents(cents)}</b>
    </span>
  );
}

export function CheckoutForm({
  config,
  containerRef,
  navigate = (url) => window.location.assign(url),
  wait = defaultWait,
}: CheckoutFormProps) {
  // Send the journey with the form link too. The phone can then continue the
  // visit. Use a ref: the capture is created after the offers request answers.
  const captureRef = useRef<CustomerCapture | null>(null);
  const form = useEmbedForm({
    config,
    containerRef,
    // The visitor must come back to this embed to go to checkout.
    redirectOnMobile: false,
    journey: async () =>
      captureRef.current ? within(captureRef.current.journey(), JOURNEY_MAX_WAIT_MS) : undefined,
  });
  const embed = form.embedConfig;
  const fieldTypes = new Set((embed?.screens ?? []).map((s) => s.config?.field?.type).filter(Boolean));
  const hasFields = REQUIRED_FIELD_TYPES.every((type) => fieldTypes.has(type));
  const offerKey = embed?.type === "checkout" && hasFields ? embed.config?.offerKey : undefined;
  // undefined = still loading; null = no such active offer for this page.
  const [offer, setOffer] = useState<ShopOffer | null | undefined>(undefined);
  // The analytics settings of the workspace, from GET offers. Null when it has none.
  const [analytics, setAnalytics] = useState<CustomerAnalyticsConfig | null>(null);
  const embedFormId = embed?.formId;
  const capture = useMemo<CustomerCapture | null>(
    () =>
      analytics && !config.preview && embedFormId
        ? createCustomerCapture(analytics, { surface: "embed_checkout" })
        : null,
    [analytics, config.preview, embedFormId],
  );
  captureRef.current = capture;
  const checkoutStarted = useRef(false);
  // Conditional offer: the last step asks how to order before the form link.
  const twoButtons = offer?.linkPriceCents !== undefined;
  // Desktop always texts the video link, whatever the embed's SMS setting;
  // mobile opens the form.
  const [desktop] = useState(isDesktop);
  // The checkout asks its own fixed questions: the source form's branching
  // (which may hang off questions this embed does not show) never hides them,
  // and the order needs email, phone and address whatever the source form
  // marks optional.
  const formConfig = useMemo(
    () =>
      embed && {
        ...embed,
        navigation: null,
        screens: embed.screens.map((screen) => {
          const field = screen.config.field;
          if (!(REQUIRED_FIELD_TYPES as readonly string[]).includes(field.type)) return screen;
          const shown = { ...field, required: true };
          if (field.type === "address") shown.placeholder = field.placeholder || "Start typing your address";
          return { ...screen, config: { ...screen.config, field: shown } };
        }),
      },
    [embed],
  );

  const [step, setStep] = useState<CheckoutStep>("contact");
  // A plain choice's option.
  const [choice, setChoice] = useState("");
  // A catalog choice's style and colour keys (settled against the offer below).
  const [pick, setPick] = useState<ShopCatalogPick>({ style: "", color: "" });
  const catalog = offer?.choice && isCatalogChoice(offer.choice) ? offer.choice : undefined;
  const plain = offer?.choice && !isCatalogChoice(offer.choice) ? offer.choice : undefined;
  // A plain choice with one option: nothing to choose.
  const onlyOption = plain?.options.length === 1 ? plain.options[0]! : undefined;
  // The steps this offer asks: Style and Color for a catalog choice, Style for a
  // plain one — each only when there is something to choose (a fixed sample
  // asks neither, and the offer step shows what the visitor orders).
  const asks = catalog ? catalogSteps(catalog) : { style: !!plain && onlyOption === undefined, color: false };
  const steps: CheckoutStep[] = [
    "contact",
    ...(asks.style ? (["style"] as const) : []),
    ...(asks.color ? (["color"] as const) : []),
    "offer",
  ];
  /** `to`, or the nearest step this offer has: a pick step it does not ask is the other one, else the offer step. */
  const stepOnScreen = (to: CheckoutStep): CheckoutStep => {
    if (steps.includes(to)) return to;
    if (to === "style" || to === "color") return steps.includes("style") ? "style" : steps.includes("color") ? "color" : "offer";
    return "contact";
  };
  // A message for one step, shown on that step only.
  const [stepError, setStepError] = useState<{ step: CheckoutStep; message: string } | null>(null);
  const [placing, setPlacing] = useState<Placing>({ state: "idle" });
  // The terms version the visitor ticked the box for. The box counts as
  // ticked only while it is the version on screen.
  const [tickedVersion, setTickedVersion] = useState<string | undefined>(undefined);
  // Bumped to read the offers again (the terms changed under the visitor).
  const [offersRead, setOffersRead] = useState(0);
  // The offers are being read again after `terms_required`: the terms on
  // screen are the old ones and cannot be accepted until the new ones arrive.
  const [refreshingOffers, setRefreshingOffers] = useState(false);
  // Conditional offer: the selected card (record a video by default).
  const [option, setOption] = useState<Intent>("link");
  // Address verification holds the contact step's Continue.
  const [verifying, setVerifying] = useState(false);
  // The intent of the submit that created the form link.
  const [intent, setIntent] = useState<Intent>("buy");
  const termsVersion = offer?.terms?.version;
  const termsAccepted = !!termsVersion && !refreshingOffers && tickedVersion === termsVersion;
  const started = useRef(false);
  // An action of the last step is creating the form link: a second press in
  // the same tick (before `submitting` renders) must not send another.
  const inFlight = useRef(false);
  // The contact step's verified answers; the last step's action submits them.
  const contact = useRef<ContactAnswers | null>(null);
  // The terms version the visitor accepted on the submit that created the form link.
  const acceptedVersion = useRef<string | undefined>(undefined);
  // The choice made on the submit that created the form link.
  const chosen = useRef<ShopChoiceValue>("");
  // The submission as the order needs it, kept from the contact step; the
  // form link id joins it once it exists.
  const submission = useRef<Omit<Parameters<typeof buildShopCheckoutContext>[0], "formLinkId"> | null>(null);
  // Focus follows the visitor's step changes (never the first render): the step's title.
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!embed) return;
    if (!offerKey) {
      setOffer(null);
      return;
    }
    if (config.preview) {
      // The builder preview has no shop behind it: show the form shape only.
      setOffer({ key: offerKey, ctaLabel: "Order now" });
      return;
    }
    let live = true;
    fetchShopOffersAnswer(config.embedApiUrl, embed.formId).then(({ offers, analytics: target }) => {
      if (!live) return;
      setAnalytics(target);
      setOffer(offers.find((o) => o.key === offerKey) ?? null);
      setRefreshingOffers(false);
    });
    return () => {
      live = false;
    };
  }, [embed, offerKey, config.embedApiUrl, config.preview, offersRead]);

  // `checkout_started`: the visitor enters the first step (the first focus
  // or press in the card). Its journey id is made then.
  const offerShown = !!offer;
  useEffect(() => {
    const root = containerRef.current;
    if (!capture || !offerShown || !root || checkoutStarted.current) return;
    const start = () => {
      if (checkoutStarted.current) return;
      checkoutStarted.current = true;
      void capture.capture("checkout_started", { offer_key: offerKey });
      remove();
    };
    const events = ["focusin", "pointerdown", "keydown"] as const;
    const remove = () => events.forEach((name) => root.removeEventListener(name, start, true));
    events.forEach((name) => root.addEventListener(name, start, true));
    return remove;
  }, [capture, offerShown, offerKey]);

  // A catalog offer (read again, perhaps): the first style is shown from the
  // start, and a pick the offer no longer lists is not kept.
  useEffect(() => {
    if (!catalog) return;
    setPick((current) => {
      const settled = settlePick(catalog, current);
      return settled.style === current.style && settled.color === current.color ? current : settled;
    });
  }, [catalog]);

  /** The choice as the request carries it, or what is missing and the step that asks for it. */
  function choiceValue(): { value: ShopChoiceValue } | { issue: { step: CheckoutStep; message: string } } | null {
    if (!offer?.choice) return null;
    if (catalog) {
      const issue = catalogPickIssue(catalog, pick);
      return issue ? { issue } : { value: { style: pick.style, color: pick.color } };
    }
    // The sole option is the answer, whatever was picked before the offer narrowed.
    const option = onlyOption ?? (plain?.options.includes(choice) ? choice : undefined);
    return option ? { value: option } : { issue: { step: "style", message: `Choose your ${offer.choice.label.toLowerCase()}.` } };
  }

  // A refused pick the visitor could not see: once the offer is read again,
  // a colour it still lacks is asked (only from the order step: a visitor who
  // went Back is never moved).
  const recheckPick = useRef(false);
  useEffect(() => {
    if (!recheckPick.current || refreshingOffers || !offer) return;
    recheckPick.current = false;
    if (step !== "offer") return;
    // The pick as the new offer settles it (its only colour taken by itself).
    const issue = catalog && catalogPickIssue(catalog, settlePick(catalog, pick));
    if (issue) goTo(stepOnScreen(issue.step), issue.message);
  }, [offer, refreshingOffers]);

  // The offer read again may ask different steps (a refusal or new terms).
  const stepsKey = steps.join(",");
  const shownSteps = useRef(stepsKey);
  useEffect(() => {
    const before = shownSteps.current.split(",");
    shownSteps.current = stepsKey;
    if (!steps.includes(step)) {
      // Never stay on a step the offer no longer has; its message goes along.
      const next = stepOnScreen(step);
      setStep(next);
      setStepError((e) => (e && e.step === step ? { ...e, step: next } : e));
      return;
    }
    // A choice the visitor has not seen (the offer now has one to make): a
    // visitor already past it is sent back to it before anything is sent; one
    // before it (went Back to Contact) meets it on the way.
    const added = steps.find((s) => (s === "style" || s === "color") && !before.includes(s));
    if (added && offer && steps.indexOf(step) > steps.indexOf(added)) goTo(added, CHECKOUT_MESSAGES.offerChanged);
  }, [stepsKey]);

  // New terms on screen: an earlier tick was for other terms.
  useEffect(() => {
    setTickedVersion(undefined);
  }, [termsVersion]);

  // The form link request is over (refused, or back on the form): the next
  // press may send one again.
  useEffect(() => {
    if (form.view === "form") inFlight.current = false;
  }, [form.view, form.submitError]);

  useEffect(() => {
    if (!moved.current) return;
    stepHeading.current?.focus({ preventScroll: true });
    // Every step starts at the top of the form.
    containerRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [step]);

  /** Show `step`, with `message` on it (or none). Values on every step are kept. */
  function goTo(next: CheckoutStep, message?: string) {
    moved.current = true;
    setStep(next);
    setStepError(message ? { step: next, message } : null);
  }

  const errorOn = (s: CheckoutStep) => (stepError?.step === s ? stepError.message : "");

  async function place() {
    if (!offer) return;
    const context = submission.current
      ? buildShopCheckoutContext({ ...submission.current, formLinkId: form.formLinkId || undefined })
      : null;
    if (!context) {
      // Unreachable while checkoutInputIssue mirrors buildShopCheckoutContext;
      // never leave the visitor on the spinner.
      setPlacing({ state: "error", message: CHECKOUT_MESSAGES.generic, retry: false });
      return;
    }
    setPlacing({ state: "placing" });
    // Analytics never holds the order: a slow or failing journey is left out.
    const journey = capture ? await within(capture.journey(), JOURNEY_MAX_WAIT_MS) : undefined;
    const body = {
      ...context.request,
      offer: offer.key,
      ...(offer.choice ? { choice: chosen.current } : {}),
      ...(offer.terms && acceptedVersion.current ? { termsAcceptedVersion: acceptedVersion.current } : {}),
      ...(journey ? { journey } : {}),
    };
    for (let attempt = 1; ; attempt += 1) {
      const result = await requestShopCheckout(context.embedApiUrl, context.formId, body);
      if (result.kind === "url") {
        if (capture) {
          await within(capture.capture("checkout_redirected", { offer_key: offer.key }), REDIRECT_EVENT_MAX_WAIT_MS);
        }
        navigate(result.url);
        return; // stay on the placing screen while the browser leaves
      }
      const shortWait =
        result.code === "in_progress" &&
        result.retryAfterMs !== undefined &&
        result.retryAfterMs <= CHECKOUT_RETRY_MAX_WAIT_MS &&
        attempt <= CHECKOUT_RETRY_MAX_ATTEMPTS;
      if (shortWait) {
        await wait(result.retryAfterMs!);
        continue;
      }
      if (result.code === "invalid_request") {
        // Back to the step that holds what the shop refused.
        started.current = false;
        setPlacing({ state: "idle" });
        form.handleResend();
        const refused = stepForRefusedField(result.field);
        // A refused pick: the offer may have changed under the visitor, so
        // read it again (a fixed sample takes its current answer by itself);
        // nothing can be sent until it is back.
        if (refused === "style" || refused === "color") {
          // The pick was not on screen (nothing to choose): once read again,
          // the offer decides where the visitor goes.
          recheckPick.current = !steps.includes(refused);
          setRefreshingOffers(true);
          setOffersRead((n) => n + 1);
        }
        goTo(stepOnScreen(refused), CHECKOUT_MESSAGES.checkDetails);
        return;
      }
      if (result.code === "terms_required") {
        // The terms changed since the page loaded: show the current ones and
        // ask again.
        started.current = false;
        acceptedVersion.current = undefined;
        setTickedVersion(undefined);
        setRefreshingOffers(true);
        setPlacing({ state: "idle" });
        form.handleResend();
        goTo("offer", CHECKOUT_MESSAGES.termsChanged);
        setOffersRead((n) => n + 1);
        return;
      }
      setPlacing({
        state: "error",
        message:
          result.code === "in_progress"
            ? CHECKOUT_MESSAGES.stillPlacing
            : result.code === "rate_limited"
              ? CHECKOUT_MESSAGES.tooMany
              : result.code === "already_ordered"
                ? CHECKOUT_MESSAGES.alreadyOrdered
                : UNAVAILABLE.has(result.code)
                  ? CHECKOUT_MESSAGES.unavailable
                  : CHECKOUT_MESSAGES.generic,
        retry: RETRYABLE.has(result.code),
      });
      return;
    }
  }

  // The form link exists (the lead is in): place the order once. "Send me the
  // link" never orders by itself: the visitor completes the form first, or
  // presses the "sent" state's full-price button.
  useEffect(() => {
    if (form.view !== "success" || started.current || config.preview || intent === "link") return;
    started.current = true;
    void place();
  }, [form.view, form.formLinkId, intent]);

  /** The "sent" state's full-price button: an order on the existing link, never a second link. */
  function buyNowAfterLink() {
    if (started.current || !form.formLinkId) return;
    started.current = true;
    void place();
  }

  /** Step 1's Continue, once the fields validate and every address is verified. */
  function handleContact(
    values: Record<string, any>,
    fields: FormEmbedField[],
    picks: ReadonlyMap<string, AddressPick>,
    verification?: AddressVerificationRecordMap,
  ) {
    setStepError(null);
    const emailField = fields.find((f) => f.type === "email");
    const email = emailField ? values[emailField.name] : undefined;
    const address = pickedAddressForCheckout(fields, values, picks);
    const issue = checkoutInputIssue({ email, address });
    if (issue) {
      setStepError({ step: "contact", message: issue });
      return;
    }
    // Same name and phone as the form link: the hook trims and formats them alike.
    const nameField = fields.find((f) => /first.?name|name/i.test(f.name) && f.type === "text");
    const phoneField = fields.find((f) => f.type === "phone");
    const phoneValue = phoneField ? String(values[phoneField.name] ?? "").trim() : "";
    submission.current = {
      embedApiUrl: config.embedApiUrl,
      formId: embed!.formId,
      email,
      name: nameField ? String(values[nameField.name] ?? "").trim() : undefined,
      phone: phoneValue ? (validatePhoneNumber(phoneValue).formatted ?? null) : null,
      address,
      utm: config.attribution.utm,
    };
    contact.current = { values, fields, picks: new Map(picks), verification };
    goTo(steps[1]!);
  }

  /** The Style or Color step's Continue: on once what that step asks for is chosen. */
  function handleChoiceStep(event: Event) {
    event.preventDefault();
    const picked = choiceValue();
    // The Style step does not hold the colour: only its own issue stops it.
    if (picked && "issue" in picked && (picked.issue.step === step || step === "color")) {
      setStepError({ step, message: picked.issue.message });
      return;
    }
    goTo(steps[steps.indexOf(step) + 1]!);
  }

  /** The last step's action: create the form link the pressed button asks for. */
  function handleOffer(event: Event) {
    event.preventDefault();
    if (!offer || !contact.current || inFlight.current || form.submitting) return;
    setStepError(null);
    form.clearSubmitError();
    const picked = choiceValue();
    if (picked && "issue" in picked) {
      goTo(stepOnScreen(picked.issue.step), picked.issue.message);
      return;
    }
    if (offer.terms && !termsAccepted) {
      setStepError({ step: "offer", message: CHECKOUT_MESSAGES.acceptTerms });
      return;
    }
    acceptedVersion.current = offer.terms && termsAccepted ? termsVersion : undefined;
    chosen.current = picked ? picked.value : "";
    // The card selected when the visitor submits.
    const submitIntent: Intent = twoButtons && option === "link" ? "link" : "buy";
    setIntent(submitIntent);
    inFlight.current = true;
    const { values, fields, picks, verification } = contact.current;
    if (!twoButtons) {
      form.handleFormSubmit(values, fields, picks, verification);
      return;
    }
    form.submitWithOptions(
      submitIntent === "link"
        ? {
            // The marker the form's success screen reads to offer the discount.
            // `_shopChoice`: the plain option (a string) or the catalog pick
            // (`{style, color}` keys), as the checkout link request sends it.
            preData: { _shopOffer: offer.key, ...(picked ? { _shopChoice: picked.value } : {}) },
            // Desktop texts the link whatever the embed's SMS setting; mobile
            // opens the form instead (a redirect sends no SMS).
            redirectOnMobile: true,
            sendSMS: true,
          }
        : { sendSMS: false, sendReminderSMS: false },
      values,
      fields,
      picks,
      verification,
    );
  }

  if (form.view === "loading" || (embed && offer === undefined)) {
    return <ContactSkeleton />;
  }

  if (!embed || offer === null || !offer) {
    return (
      <div class="fvc-status">
        <p>{form.view === "error" ? "Unable to load form. Please try again." : CHECKOUT_MESSAGES.unavailable}</p>
        {form.view === "error" && (
          <button type="button" class={`${OUTLINE} fvc-sm`} onClick={form.loadForm}>
            Try again
          </button>
        )}
      </div>
    );
  }

  // Desktop "send me the link": the link is on its way, nothing ordered yet.
  const showSent = form.view === "success" && intent === "link" && placing.state === "idle" && !config.preview;
  const showPlacing =
    form.view === "submitting" || (form.view === "success" && placing.state !== "error" && !showSent);
  const sendingLink = form.view === "submitting" && intent === "link";

  if (form.view === "success" && placing.state === "error") {
    return (
      <div class="fvc-status" role="alert">
        <p>{placing.message}</p>
        {placing.retry && (
          <button type="button" class={PRIMARY} onClick={() => void place()}>
            Try again
          </button>
        )}
        <Secure />
      </div>
    );
  }

  if (showSent) {
    return (
      <div class="fvc-status" data-fv-checkout-sent>
        <span class="fvc-icon">
          <Icon name="phone" size={24} />
        </span>
        <h3>{CHECKOUT_MESSAGES.linkSent}</h3>
        <p>
          Complete the form from the link to get the discounted price
          {offer.linkPriceCents !== undefined ? ` of ${formatPriceCents(offer.linkPriceCents)}` : ""}.
        </p>
        <button type="button" class={`${OUTLINE} fvc-sm`} data-fv-checkout-buy-now onClick={buyNowAfterLink}>
          {CHECKOUT_MESSAGES.buyNowAfterLink}
          {offer.priceCents !== undefined ? ` (${formatPriceCents(offer.priceCents)})` : ""}
        </button>
        <Secure />
      </div>
    );
  }


  const description = embed.config?.description ?? offer.pitch;
  // The step on screen counts even in the render before a dropped step is left.
  const stepNumber = steps.indexOf(steps.includes(step) ? step : stepOnScreen(step)) + 1;
  const choiceLabel = offer.choice?.label.toLowerCase();
  const title =
    step === "contact"
      ? (embed.config?.title ?? offer.ctaLabel)
      : step === "style"
        ? `Pick a ${catalog ? CATALOG_MESSAGES.styleHeading.toLowerCase() : choiceLabel}`
        : step === "color"
          ? "Pick a color"
          : twoButtons
            ? "Make a selection"
            : "Review your order";
  const discountCents = offerDiscountCents(offer);
  const termsMissing = offer.terms !== undefined && !termsAccepted;
  const offerDisabled = form.submitting || termsMissing || refreshingOffers;
  const pickedStyle = catalog ? styleOf(catalog, pick.style) : undefined;
  const pickedColor = colorOf(pickedStyle, pick.color);
  // Something no step asked for (the style or the colour): the offer step
  // shows what the visitor orders. With nothing asked at all (a fixed sample),
  // the offer's own name leads, then what it is made as, then its pitch: a
  // bundle like "Sample door + color swatch" names everything it includes.
  const fixed = catalog ? !asks.style && !asks.color : onlyOption !== undefined;
  const named = fixed && offer.label !== undefined;
  const orderedItem =
    catalog && pickedStyle && (!asks.color || !asks.style)
      ? {
          imageUrl: pickedColor?.imageUrl ?? pickedStyle.imageUrl,
          fallbackImageUrl: pickedColor?.imageUrl ? pickedStyle.imageUrl : undefined,
          ...(named
            ? {
                name: offer.label!,
                detail: [pickedStyle.label, pickedColor?.label].filter(Boolean).join(", "),
                note: offer.pitch,
              }
            : { name: pickedStyle.label, detail: pickedColor?.label }),
        }
      : onlyOption !== undefined
        ? named
          ? { name: offer.label!, detail: onlyOption, note: offer.pitch }
          : { name: onlyOption }
        : undefined;
  const ctaLabel = !twoButtons
    ? offer.ctaLabel
    : option === "buy"
      ? CHECKOUT_MESSAGES.continueToCheckout
      : desktop
        ? CHECKOUT_MESSAGES.textLink
        : CHECKOUT_MESSAGES.openVideoForm;
  const backButton = (
    <button
      type="button"
      class={OUTLINE}
      disabled={form.submitting}
      data-fv-checkout-back
      onClick={() => goTo(steps[stepNumber - 2]!)}
    >
      {CHECKOUT_MESSAGES.back}
    </button>
  );
  const continueButton = (formId: string, disabled = false) => (
    <button type="submit" form={formId} class={PRIMARY} disabled={disabled} data-fv-checkout-continue>
      <span>{CHECKOUT_MESSAGES.continue}</span>
      <Icon name="arrow" />
    </button>
  );
  const optionCard = (value: Intent, children: ComponentChildren) => (
    <label class={`fvc-card${option === value ? " on" : ""}`} data-fv-checkout-option={value}>
      <input
        type="radio"
        name="fv-checkout-option"
        value={value}
        checked={option === value}
        disabled={form.submitting}
        onChange={() => {
          setOption(value);
          setStepError(null);
        }}
      />
      <span class="fvc-card-b">{children}</span>
    </label>
  );
  const onPick = (next: ShopCatalogPick) => {
    setPick(next);
    setStepError(null);
  };

  return (
    <>
      {showPlacing && (
        <div class="fvc-status" data-fv-checkout-placing>
          <div class="fvc-spin" />
          <h3>
            {!sendingLink ? "Preparing your shopping cart…" : desktop ? "Sending your link…" : "Opening your form…"}
          </h3>
          <p>
            {sendingLink && desktop ? "Look for a text on your phone." : "Redirecting you…"}
          </p>
        </div>
      )}
      <div
        style={{ display: showPlacing ? "none" : "contents" }}
        data-fv-checkout={offer.key}
        data-fv-checkout-step={step}
      >
        <div class="fvc-head">
          <h2 ref={stepHeading} tabIndex={-1} class="fvc-title" data-fv-checkout-title>
            {title}
          </h2>
          {step === "contact" && description && (
            <p class="fvc-desc" data-fv-checkout-description>
              {description}
            </p>
          )}
          <div class="fvc-bar" aria-hidden="true">
            {steps.map((key, i) => (
              <span key={key} class={i < stepNumber ? "on" : undefined} />
            ))}
          </div>
          <p class="fvc-step" data-fv-checkout-progress>
            Step {stepNumber} of {steps.length}
          </p>
        </div>

        {/* Always mounted: Back keeps the answers, and a refusal can return here. */}
        <div style={{ display: step === "contact" ? "contents" : "none" }}>
          <EmbedFormInner
            embedConfig={formConfig!}
            submitting={form.submitting}
            submitError={errorOn("contact")}
            onSubmit={handleContact}
            onVerifyingChange={setVerifying}
            onSubmitAttempt={() => {
              setStepError(null);
              form.clearSubmitError();
            }}
            prefill={config.prefill}
            addressSearchUrl={form.addressSearchUrl}
            formId="fv-checkout-form"
            formClass="fvc-body"
          >
            {null}
          </EmbedFormInner>
        </div>

        {step === "style" && (
          <form id="fv-checkout-style" class="fvc-body" onSubmit={handleChoiceStep} noValidate>
            <div class="fvc-pick">
              {catalog && (
                <TileGrid
                  name="styles"
                  label={CATALOG_MESSAGES.styleHeading}
                  items={catalog.styles}
                  selected={pick.style}
                  onSelect={(key) => onPick(pickForStyle(catalog, pick, key))}
                  media={catalog.styles.some((s) => s.imageUrl) ? (item) => <StyleMedia style={item} /> : undefined}
                />
              )}
              {plain && (
                <TileGrid
                  name="choice"
                  label={plain.label}
                  items={plain.options.map((o) => ({ key: o, label: o }))}
                  selected={choice}
                  onSelect={(key) => {
                    setChoice(key);
                    setStepError(null);
                  }}
                />
              )}
            </div>
            <StepError message={errorOn("style")} />
          </form>
        )}

        {step === "color" && pickedStyle && (
          <form id="fv-checkout-color" class="fvc-body" onSubmit={handleChoiceStep} noValidate>
            <div class="fvc-pick">
              <TileGrid
                name="colors"
                label={CATALOG_MESSAGES.colorHeading}
                items={pickedStyle.colors}
                selected={pick.color}
                onSelect={(key) => onPick({ style: pickedStyle.key, color: key })}
                media={(item) => <ColorMedia color={item} />}
              />
            </div>
            <StepError message={errorOn("color")} />
          </form>
        )}

        {step === "offer" && (
          <form id="fv-checkout-offer" class="fvc-body" onSubmit={handleOffer} noValidate>
            {orderedItem && <OrderedItem {...orderedItem} />}
            {!twoButtons && offer.priceCents !== undefined && (
              <p class="fvc-price">
                <Price cents={offer.priceCents} />
              </p>
            )}
            {twoButtons && (
              <div class="fvc-opts" role="radiogroup" aria-labelledby="fv-checkout-how">
                <p id="fv-checkout-how" class="fvc-q">
                  {CHECKOUT_MESSAGES.howToOrder}
                </p>
                {optionCard(
                  "link",
                  <>
                    <span class="fvc-card-h">
                      {CHECKOUT_MESSAGES.recordVideo}
                      {discountCents !== undefined && (
                        <span class="fvc-badge" data-fv-checkout-save>
                          {saveLabel(discountCents)}
                        </span>
                      )}
                    </span>
                    <span class="fvc-price" data-fv-checkout-link-price>
                      <b>{formatPriceCents(offer.linkPriceCents!)}</b>
                      {offer.priceCents !== undefined && <s data-fv-checkout-was>{formatPriceCents(offer.priceCents)}</s>}
                    </span>
                    <ul class="fvc-list">
                      <li>
                        <Icon name="phone" />
                        {desktop ? "We text you a link to a short form." : "We open a short form for you."}
                      </li>
                      <li>
                        <Icon name="video" />
                        Record a quick video of your space from your phone.
                      </li>
                      <li>
                        <Icon name="check" />
                        Your {formatPriceCents(offer.linkPriceCents!)} price is locked in.
                      </li>
                    </ul>
                  </>,
                )}
                {optionCard(
                  "buy",
                  <>
                    <span class="fvc-card-h">
                      {CHECKOUT_MESSAGES.skipVideo}
                      {offer.priceCents !== undefined && (
                        <span class="fvc-price">
                          <Price cents={offer.priceCents} />
                        </span>
                      )}
                    </span>
                    <span class="fvc-sub">{CHECKOUT_MESSAGES.skipVideoNote}</span>
                  </>,
                )}
              </div>
            )}
            {offer.terms && (
              <label class="fvc-terms" data-fv-checkout-terms>
                <input
                  type="checkbox"
                  checked={termsAccepted}
                  disabled={refreshingOffers}
                  onChange={(e) => {
                    const ticked = (e.target as HTMLInputElement).checked && !refreshingOffers;
                    setTickedVersion(ticked ? termsVersion : undefined);
                    setStepError(null);
                  }}
                />
                <span>
                  I agree to the{" "}
                  <a href={offer.terms.url} target="_blank" rel="noopener noreferrer">
                    {offer.terms.label}
                  </a>
                  .
                </span>
              </label>
            )}
            <StepError message={errorOn("offer") || form.submitError} />
          </form>
        )}

        <div class={step === "style" || step === "color" ? "fvc-foot fvc-sep" : "fvc-foot"}>
          {step === "contact" && continueButton("fv-checkout-form", form.submitting || verifying)}
          {(step === "style" || step === "color") && (
            <div class="fvc-row">
              {backButton}
              {continueButton(`fv-checkout-${step}`)}
            </div>
          )}
          {step === "offer" && (
            <>
              <div class="fvc-row">
                {backButton}
                <button type="submit" form="fv-checkout-offer" class={PRIMARY} disabled={offerDisabled} data-fv-checkout-cta>
                  {ctaLabel}
                </button>
              </div>
              {termsMissing && (
                <p class="fvc-hint" data-fv-checkout-terms-hint>
                  {CHECKOUT_MESSAGES.agreeHint}
                </p>
              )}
            </>
          )}
          <Secure />
        </div>
      </div>
    </>
  );
}
