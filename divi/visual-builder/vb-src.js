/**
 * FormVue Divi 5 Visual Builder bundle (template).
 *
 * divi/build-divi.mjs replaces the metadata marker below with the generated
 * module metadata and writes the result to build/divi/formvue-divi-vb.js.
 * Runs inside the Visual Builder app window; all dependencies are Divi-provided
 * globals (see webpack externals in elegantthemes/d5-extension-example-modules),
 * so no bundler is needed.
 */
(function () {
  "use strict";

  var METADATA = __FVLC_DIVI_METADATA__;

  // Divi's SDK base is derived from this script's own URL:
  // .../build/divi/formvue-divi-vb.js → .../build/sdk
  var scriptSrc = document.currentScript && document.currentScript.src ? document.currentScript.src : "";
  var SDK_BASE = scriptSrc.replace(/build\/divi\/[^/?#]+([?#].*)?$/, "build/sdk");

  // Mode → bundle file, window global, and init method (same map as the
  // Gutenberg blocks in blocks/shared/sdk.js).
  var MODES = {
    inline: { bundle: "formvue-inline.js", global: "FormVueInline", method: "button" },
    modal: { bundle: "formvue-modal.js", global: "FormVueModal", method: "button" },
    contact: { bundle: "formvue-contact.js", global: "FormVueContact", method: "render" },
    content: { bundle: "formvue-content.js", global: "FormVueContent", method: "render" },
  };

  var loaded = {};
  var pending = {};
  function loadSDK(mode) {
    var cfg = MODES[mode] || MODES.inline;
    if (window[cfg.global] || loaded[mode]) {
      loaded[mode] = true;
      return Promise.resolve();
    }
    if (pending[mode]) {
      return pending[mode];
    }
    pending[mode] = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = SDK_BASE + "/" + cfg.bundle;
      script.onload = function () {
        loaded[mode] = true;
        delete pending[mode];
        resolve();
      };
      script.onerror = function (err) {
        delete pending[mode];
        reject(err);
      };
      document.head.appendChild(script);
    });
    return pending[mode];
  }

  function triBool(value) {
    if (value === "" || value == null) return undefined;
    return ["1", "yes", "true", "on"].indexOf(String(value).toLowerCase()) !== -1;
  }

  // Build SDK options from the module's `fv` attribute values (camelCase
  // subNames). Mirrors blocks/shared/sdk.js, minus the global settings
  // fallback — window.fvlcDefaults is not injected into the builder app
  // window, so the preview reflects the module's own settings only.
  function buildOptions(mode, a) {
    // preview: true suppresses SDK tracking (impressions/submits) so builder
    // edit sessions never pollute production analytics.
    var options = { formId: a.formId || "preview", preview: true };

    if (mode !== "inline" && a.embedId) options.id = a.embedId;
    if (a.locale) options.locale = a.locale;

    var mnt = triBool(a.mobileNewTab);
    if (mnt !== undefined) options.mobileNewTab = mnt;

    var attribution = {};
    if (a.campaignId) attribution.campaignId = a.campaignId;
    if (a.campaignSlug) attribution.campaignSlug = a.campaignSlug;
    var utm = {};
    if (a.utmSource) utm.source = a.utmSource;
    if (a.utmMedium) utm.medium = a.utmMedium;
    if (a.utmCampaign) utm.campaign = a.utmCampaign;
    if (a.utmContent) utm.content = a.utmContent;
    if (a.utmTerm) utm.term = a.utmTerm;
    if (Object.keys(utm).length) attribution.utm = utm;
    var pqp = triBool(a.passQueryParams);
    if (pqp !== undefined) attribution.passQueryParams = pqp;
    if (Object.keys(attribution).length) options.attribution = attribution;

    if (mode === "inline" || mode === "modal") {
      if (a.text) options.text = a.text;
      if (a.label) options.label = a.label;
      if (a.size && a.size !== "md") options.size = a.size;
      if (a.width && a.width !== "auto") options.width = a.width;
      if (triBool(a.glass)) options.glass = true;
      var radius = parseInt(a.borderRadius, 10);
      if (!isNaN(radius) && radius !== 10) options.borderRadius = radius;
      if (a.variant && a.variant !== "default") options.variant = a.variant;
      if (a.buttonBorder) options.buttonBorder = a.buttonBorder;
      if (mode === "inline" && a.inputBorder) options.inputBorder = a.inputBorder;

      var colors = {};
      if (a.buttonColor) colors.button = a.buttonColor;
      if (a.buttonTextColor) colors.buttonText = a.buttonTextColor;
      if (a.logoColor) colors.logo = a.logoColor;
      if (a.logoIconColor) colors.logoIcon = a.logoIconColor;
      if (a.labelColor) colors.label = a.labelColor;
      if (Object.keys(colors).length) options.colors = colors;
    }

    return options;
  }

  function makeEdit(mode, React, ModuleContainer) {
    return function FormVueDiviEdit(props) {
      var previewRef = React.useRef(null);
      var fvAttr = props.attrs && props.attrs.fv && props.attrs.fv.innerContent && props.attrs.fv.innerContent.desktop
        ? props.attrs.fv.innerContent.desktop.value || {}
        : {};
      var options = buildOptions(mode, fvAttr);
      var optionsKey = JSON.stringify(options);
      var ready = !!fvAttr.formId;

      React.useEffect(function () {
        if (!ready || !previewRef.current) return;
        loadSDK(mode)
          .then(function () {
            var cfg = MODES[mode];
            var sdk = window[cfg.global];
            var host = previewRef.current;
            if (!sdk || !host) return;
            while (host.firstChild) {
              host.removeChild(host.firstChild);
            }
            var target = document.createElement("div");
            host.appendChild(target);
            sdk[cfg.method](target, JSON.parse(optionsKey));
          })
          .catch(function (err) {
            console.error("FormVue: Failed to load SDK in Visual Builder", err);
          });
      }, [optionsKey, ready]);

      var preview = ready
        ? React.createElement("div", { ref: previewRef, style: { pointerEvents: "none" } })
        : React.createElement(
            "div",
            {
              style: {
                padding: "20px",
                background: "#f0f0f0",
                borderRadius: "8px",
                textAlign: "center",
                color: "#666",
              },
            },
            "FormVue: enter a Form ID in the module's Form settings."
          );

      var inner = React.createElement(
        "div",
        { className: "formvue_module_host" },
        preview
      );

      if (!ModuleContainer) {
        return inner;
      }

      return React.createElement(
        ModuleContainer,
        {
          attrs: props.attrs,
          elements: props.elements,
          id: props.id,
          name: props.name,
        },
        inner
      );
    };
  }

  function register() {
    var divi = window.divi || {};
    var vendor = window.vendor || {};
    var React = vendor.React;
    var moduleLibrary = divi.moduleLibrary;
    var ModuleContainer = divi.module ? divi.module.ModuleContainer : null;

    if (!React || !moduleLibrary || typeof moduleLibrary.registerModule !== "function") {
      console.error("FormVue: Divi Visual Builder globals not found; modules not registered.");
      return;
    }

    Object.keys(METADATA).forEach(function (mode) {
      moduleLibrary.registerModule(METADATA[mode], {
        renderers: {
          edit: makeEdit(mode, React, ModuleContainer),
        },
      });
    });
  }

  var hooks = window.vendor && window.vendor.wp ? window.vendor.wp.hooks : null;
  if (hooks && typeof hooks.addAction === "function") {
    hooks.addAction("divi.moduleLibrary.registerModuleLibraryStore.after", "formvue", register);
  } else {
    console.error("FormVue: wp.hooks vendor global not found; Divi modules not registered.");
  }
})();
