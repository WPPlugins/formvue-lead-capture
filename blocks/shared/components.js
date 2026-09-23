import { __ } from "@wordpress/i18n";
import {
  PanelBody,
  TextControl,
  SelectControl,
  ToggleControl,
  RangeControl,
  ColorPalette,
} from "@wordpress/components";
import { useEffect, useRef } from "@wordpress/element";
import { loadSDK, MODES, defaults } from "./sdk.js";

// Live preview that mounts the real SDK widget for a mode. `options` is the
// already-built SDK options object; `ready` gates rendering (e.g. has form ID).
export function Preview({ mode, options, ready }) {
  const previewRef = useRef(null);
  const optionsKey = JSON.stringify(options);

  useEffect(() => {
    if (!ready || !previewRef.current) return;
    const cfg = MODES[mode] || MODES.inline;
    loadSDK(mode)
      .then(() => {
        const sdk = window[cfg.global];
        if (!sdk || !previewRef.current) return;
        while (previewRef.current.firstChild) {
          previewRef.current.removeChild(previewRef.current.firstChild);
        }
        const target = document.createElement("div");
        previewRef.current.appendChild(target);
        // preview: true suppresses SDK tracking (impressions/submits) so
        // editor sessions never pollute production analytics.
        sdk[cfg.method](target, { ...options, preview: true });
      })
      .catch((err) => {
        console.error("FormVue: Failed to load SDK", err);
      });
  }, [mode, optionsKey, ready]);

  if (!ready) {
    return (
      <div
        style={{
          padding: "20px",
          background: "#f0f0f0",
          borderRadius: "8px",
          textAlign: "center",
          color: "#666",
        }}
      >
        {__("Enter a Form ID in Settings → FormVue or in the block sidebar.", "formvue-lead-capture")}
      </div>
    );
  }

  return <div ref={previewRef} style={{ pointerEvents: "none" }} />;
}

// Shared "Form" panel: Form ID + (optionally) Embed Config ID + Locale.
export function ConnectionPanel({ attributes, setAttributes, showEmbedId }) {
  const { formId, embedId, locale } = attributes;
  return (
    <PanelBody title={__("Form", "formvue-lead-capture")} initialOpen={true}>
      <TextControl
        label={__("Form ID", "formvue-lead-capture")}
        value={formId}
        onChange={(val) => setAttributes({ formId: val })}
        placeholder={defaults.form_id || ""}
        help={
          !formId && defaults.form_id
            ? __("Using default from Settings → FormVue", "formvue-lead-capture")
            : __("Required. Find this in your FormVue dashboard.", "formvue-lead-capture")
        }
      />
      {showEmbedId && (
        <TextControl
          label={__("Embed Config ID", "formvue-lead-capture")}
          value={embedId}
          onChange={(val) => setAttributes({ embedId: val })}
          placeholder={defaults.embed_id || ""}
          help={__("Optional embed configuration ID.", "formvue-lead-capture")}
        />
      )}
      <TextControl
        label={__("Locale", "formvue-lead-capture")}
        value={locale}
        onChange={(val) => setAttributes({ locale: val })}
        placeholder={defaults.locale || "e.g. en-US"}
      />
    </PanelBody>
  );
}

// Shared "Button" content controls (text/label/size/width/glass) for inline/modal.
export function ButtonContentControls({ attributes, setAttributes }) {
  const { text, label, size, width, glass } = attributes;
  return (
    <>
      <TextControl
        label={__("Button Text", "formvue-lead-capture")}
        value={text}
        onChange={(val) => setAttributes({ text: val })}
        placeholder="Start Your Free Estimate"
      />
      <TextControl
        label={__("Label Text", "formvue-lead-capture")}
        value={label}
        onChange={(val) => setAttributes({ label: val })}
        placeholder="Get Faster Quotes With Video:"
      />
      <SelectControl
        label={__("Size", "formvue-lead-capture")}
        value={size}
        options={[
          { label: __("Small", "formvue-lead-capture"), value: "sm" },
          { label: __("Medium", "formvue-lead-capture"), value: "md" },
          { label: __("Large", "formvue-lead-capture"), value: "lg" },
        ]}
        onChange={(val) => setAttributes({ size: val })}
      />
      <SelectControl
        label={__("Width", "formvue-lead-capture")}
        value={width}
        options={[
          { label: __("Auto (fit content)", "formvue-lead-capture"), value: "auto" },
          { label: __("Full Width", "formvue-lead-capture"), value: "full" },
        ]}
        onChange={(val) => setAttributes({ width: val })}
      />
      <ToggleControl
        label={__("Glass Effect", "formvue-lead-capture")}
        checked={glass}
        onChange={(val) => setAttributes({ glass: val })}
      />
    </>
  );
}

// Shared "Style" panel for inline/modal. `showInputBorder` adds the inline-only field.
export function StylePanel({ attributes, setAttributes, showInputBorder }) {
  const {
    variant,
    borderRadius,
    buttonColor,
    buttonTextColor,
    logoColor,
    logoIconColor,
    labelColor,
    buttonBorder,
    inputBorder,
  } = attributes;
  return (
    <PanelBody title={__("Style", "formvue-lead-capture")} initialOpen={false}>
      <SelectControl
        label={__("Variant", "formvue-lead-capture")}
        value={variant}
        options={[
          { label: __("Default", "formvue-lead-capture"), value: "default" },
          { label: __("Primary", "formvue-lead-capture"), value: "primary" },
          { label: __("Outline", "formvue-lead-capture"), value: "outline" },
        ]}
        onChange={(val) => setAttributes({ variant: val })}
      />
      <RangeControl
        label={__("Border Radius", "formvue-lead-capture")}
        value={borderRadius}
        onChange={(val) => setAttributes({ borderRadius: val })}
        min={0}
        max={30}
      />
      <p style={{ marginBottom: 4, fontWeight: 500 }}>{__("Button Color", "formvue-lead-capture")}</p>
      <ColorPalette value={buttonColor} onChange={(val) => setAttributes({ buttonColor: val || "" })} clearable={true} />
      <p style={{ marginBottom: 4, fontWeight: 500 }}>{__("Button Text Color", "formvue-lead-capture")}</p>
      <ColorPalette value={buttonTextColor} onChange={(val) => setAttributes({ buttonTextColor: val || "" })} clearable={true} />
      <p style={{ marginBottom: 4, fontWeight: 500 }}>{__("Logo Background", "formvue-lead-capture")}</p>
      <ColorPalette value={logoColor} onChange={(val) => setAttributes({ logoColor: val || "" })} clearable={true} />
      <p style={{ marginBottom: 4, fontWeight: 500 }}>{__("Logo Icon Color", "formvue-lead-capture")}</p>
      <ColorPalette value={logoIconColor} onChange={(val) => setAttributes({ logoIconColor: val || "" })} clearable={true} />
      <p style={{ marginBottom: 4, fontWeight: 500 }}>{__("Label Color", "formvue-lead-capture")}</p>
      <ColorPalette value={labelColor} onChange={(val) => setAttributes({ labelColor: val || "" })} clearable={true} />
      <TextControl
        label={__("Button Border", "formvue-lead-capture")}
        value={buttonBorder}
        onChange={(val) => setAttributes({ buttonBorder: val })}
        placeholder="e.g. 1px solid #ccc"
      />
      {showInputBorder && (
        <TextControl
          label={__("Input Border", "formvue-lead-capture")}
          value={inputBorder}
          onChange={(val) => setAttributes({ inputBorder: val })}
          placeholder="e.g. 1px solid #ddd"
        />
      )}
    </PanelBody>
  );
}

// Shared "Attribution & Tracking" panel — identical for all modes.
export function AttributionPanel({ attributes, setAttributes }) {
  const {
    mobileNewTab,
    campaignId,
    campaignSlug,
    utmSource,
    utmMedium,
    utmCampaign,
    utmContent,
    utmTerm,
    passQueryParams,
    params,
  } = attributes;
  return (
    <PanelBody title={__("Attribution & Tracking", "formvue-lead-capture")} initialOpen={false}>
      <SelectControl
        label={__("Mobile: Open in New Tab", "formvue-lead-capture")}
        value={mobileNewTab}
        options={[
          { label: __("SDK default", "formvue-lead-capture"), value: "" },
          { label: __("New tab", "formvue-lead-capture"), value: "yes" },
          { label: __("Same tab", "formvue-lead-capture"), value: "no" },
        ]}
        onChange={(val) => setAttributes({ mobileNewTab: val })}
      />
      <TextControl label={__("Campaign ID", "formvue-lead-capture")} value={campaignId} onChange={(val) => setAttributes({ campaignId: val })} />
      <TextControl label={__("Campaign Slug", "formvue-lead-capture")} value={campaignSlug} onChange={(val) => setAttributes({ campaignSlug: val })} placeholder="e.g. auto" />
      <TextControl label={__("UTM Source", "formvue-lead-capture")} value={utmSource} onChange={(val) => setAttributes({ utmSource: val })} />
      <TextControl label={__("UTM Medium", "formvue-lead-capture")} value={utmMedium} onChange={(val) => setAttributes({ utmMedium: val })} />
      <TextControl label={__("UTM Campaign", "formvue-lead-capture")} value={utmCampaign} onChange={(val) => setAttributes({ utmCampaign: val })} />
      <TextControl label={__("UTM Content", "formvue-lead-capture")} value={utmContent} onChange={(val) => setAttributes({ utmContent: val })} />
      <TextControl label={__("UTM Term", "formvue-lead-capture")} value={utmTerm} onChange={(val) => setAttributes({ utmTerm: val })} />
      <SelectControl
        label={__("Pass Page Query Params", "formvue-lead-capture")}
        value={passQueryParams}
        options={[
          { label: __("SDK default (on)", "formvue-lead-capture"), value: "" },
          { label: __("On", "formvue-lead-capture"), value: "yes" },
          { label: __("Off", "formvue-lead-capture"), value: "no" },
        ]}
        onChange={(val) => setAttributes({ passQueryParams: val })}
      />
      <TextControl
        label={__("Extra Params", "formvue-lead-capture")}
        value={params}
        onChange={(val) => setAttributes({ params: val })}
        placeholder="service_type=permanent_architectural_lighting&city=austin"
        help={__(
          "A query string that prefills the form. Page query params are merged in first; these values win on a shared key.",
          "formvue-lead-capture",
        )}
      />
    </PanelBody>
  );
}

// save() for every block — null because rendering is server-side.
export function nullSave() {
  return null;
}
