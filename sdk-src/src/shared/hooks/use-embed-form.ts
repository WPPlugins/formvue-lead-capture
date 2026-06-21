import { useState, useEffect, useRef } from "preact/hooks";

import { fetchFormEmbed, submitPhoneNumber, resendFormLink, FormVueApiError } from "../api.js";
import { validatePhoneNumber } from "../validation.js";
import { applyTheme } from "../theme.js";
import type { BaseConfig, FormEmbedConfig, FormEmbedField } from "../types.js";

export type View = "loading" | "form" | "submitting" | "success" | "error" | "coupon" | "resending";

interface UseEmbedFormOptions {
  config: BaseConfig & { id: string };
  containerRef: { current: HTMLElement | null };
  onSuccessView?: () => void;
  onResendView?: () => void;
  /**
   * When "coupon", a coupon interstitial is shown between submit and success:
   * the form-link is created with `sendSMS: false` and the SMS is sent only
   * when the user confirms via `submitResend`. Default mode is unchanged.
   */
  mode?: "default" | "coupon";
}

export function useEmbedForm({ config, containerRef, onSuccessView, onResendView, mode }: UseEmbedFormOptions) {
  const couponMode = mode === "coupon";
  const [view, setView] = useState<View>("loading");
  const [embedConfig, setEmbedConfig] = useState<FormEmbedConfig | null>(null);
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [successName, setSuccessName] = useState("");
  const [formLinkId, setFormLinkId] = useState("");

  function loadForm() {
    // Builder preview: use the injected config and skip the network fetch.
    if (config._formConfig) {
      setEmbedConfig(config._formConfig);
      if (containerRef.current) {
        applyTheme(containerRef.current, config._formConfig.customTheme);
      }
      setView("form");
      return;
    }

    if (!config.id) {
      setView("error");
      return;
    }

    setView("loading");

    fetchFormEmbed(config.embedApiUrl, config.id)
      .then((data) => {
        setEmbedConfig(data);

        if (containerRef.current) {
          applyTheme(containerRef.current, data.customTheme);
        }

        setView("form");
      })
      .catch(() => {
        setView("error");
      });
  }

  // Reload when the form changes or the builder pushes a new preview config.
  useEffect(() => { loadForm(); }, [config.id, config._formConfig]);

  function handleFormSubmit(values: Record<string, any>, fields: FormEmbedField[]) {
    if (submitting || !embedConfig) return;

    setSubmitError("");

    const trimmed: Record<string, any> = {};
    for (const [name, val] of Object.entries(values)) {
      trimmed[name] = typeof val === "string" ? val.trim() : val;
    }

    const phoneField = fields.find((f) => f.type === "phone");
    if (!phoneField) {
      setSubmitError("Form configuration error: no phone field found.");
      return;
    }

    const phoneValue = trimmed[phoneField.name];
    const phoneEmpty = !phoneValue;
    let phoneFormatted: string | null = null;

    if (phoneEmpty && phoneField.required) {
      setSubmitError("Phone number is required.");
      return;
    }

    if (!phoneEmpty) {
      const phoneValidation = validatePhoneNumber(phoneValue);
      if (!phoneValidation.isValid || !phoneValidation.formatted) {
        setSubmitError("Invalid phone number.");
        return;
      }
      phoneFormatted = phoneValidation.formatted;
    }

    const preData: Record<string, unknown> = {};
    for (const field of fields) {
      if (field.type === "phone") {
        preData[field.name] = phoneFormatted ?? "";
      } else {
        preData[field.name] = trimmed[field.name];
      }
    }

    const nameField = fields.find((f) => /first.?name|name/i.test(f.name) && f.type === "text");
    const rawName = nameField ? String(trimmed[nameField.name] ?? "").split(/\s+/)[0] : "";
    setSuccessName(rawName);

    const payload = {
      formId: embedConfig.formId,
      entityId: phoneFormatted ?? "",
      phoneNumber: phoneFormatted ?? "",
      utmSource: config.attribution.utm.source,
      preData,
      campaignId: config.attribution.campaignId,
      campaignSlug: config.attribution.campaignSlug,
      utm: config.attribution.utm,
      metadata: {
        ...config.embed,
        ...config.attribution.metadata,
      },
      ...(couponMode ? { sendSMS: false } : {}),
    };

    config.onSubmit?.(phoneFormatted ?? "");

    // Preview mode: hand the payload to the builder, skip the network, mirror
    // the real flow's next view (coupon interstitial or success).
    if (config.preview) {
      config.onPreviewSubmit?.(payload);
      if (couponMode) {
        setView("coupon");
      } else {
        onSuccessView?.();
        setView("success");
      }
      return;
    }

    setSubmitting(true);
    setView("submitting");

    submitPhoneNumber(config.embedApiUrl, payload)
      .then((data) => {
        setFormLinkId(typeof data?.id === "string" ? data.id : "");
        if (couponMode) {
          setSubmitting(false);
          setView("coupon");
        } else {
          onSuccessView?.();
          setView("success");
          config.onSuccess?.(data);
        }
      })
      .catch((err) => {
        setSubmitting(false);
        setView("form");

        const isKnownError =
          err instanceof FormVueApiError &&
          (err.status === 400 || err.status === 404 || err.status === 422 || err.status === 429);
        setSubmitError(
          isKnownError ? err.message : "Something went wrong. Please try again."
        );

        const error = err instanceof Error ? err : new Error("Unknown error");
        config.onError?.(error);
      });
  }

  function handleResend() {
    onResendView?.();
    setView("form");
    setSubmitting(false);
    setSubmitError("");
  }

  /**
   * Coupon-flow CTA: sends the SMS for the already-created form-link via the
   * resend endpoint. Distinct from `handleResend` (the success-view link).
   */
  function submitResend() {
    if (config.preview) {
      onSuccessView?.();
      setView("success");
      return;
    }

    if (!couponMode || !formLinkId || view === "resending") return;

    setSubmitError("");
    setView("resending");

    resendFormLink(config.embedApiUrl, formLinkId)
      .then((data) => {
        onSuccessView?.();
        setView("success");
        config.onSuccess?.(data);
      })
      .catch((err) => {
        setView("coupon");

        const isKnownError =
          err instanceof FormVueApiError &&
          (err.status === 400 || err.status === 404 || err.status === 422 || err.status === 429);
        setSubmitError(
          isKnownError ? err.message : "Something went wrong. Please try again."
        );

        const error = err instanceof Error ? err : new Error("Unknown error");
        config.onError?.(error);
      });
  }

  return {
    view,
    embedConfig,
    submitError,
    submitting,
    successName,
    formLinkId,
    loadForm,
    handleFormSubmit,
    handleResend,
    submitResend,
  };
}
