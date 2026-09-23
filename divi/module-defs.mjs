// Single source of truth for the Divi 5 module metadata. scripts/build-divi.mjs
// turns this into build/divi/modules-json/{mode}/module.json (read by PHP at
// registration) and injects the same metadata into the Visual Builder bundle.
// Field shapes follow the official examples in
// elegantthemes/d5-extension-example-modules and d5-example-core-modules.

const TD = "formvue-lead-capture";

const FEATURES = {
  hover: false,
  sticky: false,
  responsive: false,
  dynamicContent: false,
};

function field(groupSlug, subName, priority, label, description, component) {
  return {
    groupSlug,
    attrName: "fv.innerContent",
    subName,
    label,
    description,
    render: true,
    priority,
    features: FEATURES,
    component,
  };
}

const text = (group, sub, prio, label, desc) =>
  field(group, sub, prio, label, desc, { type: "field", name: "divi/text" });

const select = (group, sub, prio, label, desc, options) =>
  field(group, sub, prio, label, desc, {
    type: "field",
    name: "divi/select",
    props: { options },
  });

const toggle = (group, sub, prio, label, desc) =>
  field(group, sub, prio, label, desc, { type: "field", name: "divi/toggle" });

const color = (group, sub, prio, label, desc) =>
  field(group, sub, prio, label, desc, { type: "field", name: "divi/color-picker" });

const range = (group, sub, prio, label, desc, min, max) =>
  field(group, sub, prio, label, desc, {
    type: "field",
    name: "divi/range",
    props: { min, max },
  });

const TRI_STATE = {
  "": { label: "SDK default" },
  yes: { label: "Yes" },
  no: { label: "No" },
};

function connectionFields(mode) {
  const items = {
    formId: text("contentConnection", "formId", 10, "Form ID", "Your FormVue form ID. Find it in the FormVue dashboard."),
  };
  if (mode !== "inline") {
    items.embedId = text("contentConnection", "embedId", 20, "Embed Config ID", "Optional embed configuration ID.");
  }
  items.locale = text("contentConnection", "locale", 30, "Locale", "Optional locale override, e.g. en-US.");
  return items;
}

function buttonContentFields() {
  return {
    text: text("contentButton", "text", 10, "Button Text", "Text shown on the call-to-action button."),
    label: text("contentButton", "label", 20, "Label Text", "Short label shown next to the button."),
    size: select("contentButton", "size", 30, "Size", "Button size.", {
      sm: { label: "Small" },
      md: { label: "Medium" },
      lg: { label: "Large" },
    }),
    width: select("contentButton", "width", 40, "Width", "Button width.", {
      auto: { label: "Auto (fit content)" },
      full: { label: "Full Width" },
    }),
  };
}

function buttonDesignFields(mode) {
  const items = {
    variant: select("designButton", "variant", 10, "Variant", "Visual style of the button.", {
      default: { label: "Default" },
      primary: { label: "Primary" },
      outline: { label: "Outline" },
    }),
    glass: toggle("designButton", "glass", 20, "Glass Effect", "Frosted glass button background."),
    borderRadius: range("designButton", "borderRadius", 30, "Border Radius", "Corner rounding in pixels.", 0, 30),
    buttonColor: color("designButton", "buttonColor", 40, "Button Color", "Background color of the button."),
    buttonTextColor: color("designButton", "buttonTextColor", 50, "Button Text Color", "Text color of the button."),
    logoColor: color("designButton", "logoColor", 60, "Logo Background", "Background color behind the logo."),
    logoIconColor: color("designButton", "logoIconColor", 70, "Logo Icon Color", "Color of the logo icon."),
    labelColor: color("designButton", "labelColor", 80, "Label Color", "Color of the label text."),
    buttonBorder: text("designButton", "buttonBorder", 90, "Button Border", "CSS border shorthand, e.g. 1px solid #ccc."),
  };
  if (mode === "inline") {
    items.inputBorder = text("designButton", "inputBorder", 100, "Input Border", "CSS border shorthand for the phone input.");
  }
  return items;
}

function attributionFields() {
  return {
    mobileNewTab: select("contentAttribution", "mobileNewTab", 10, "Mobile: Open in New Tab", "Where the mobile link opens.", TRI_STATE),
    campaignId: text("contentAttribution", "campaignId", 20, "Campaign ID", "Attribution campaign ID."),
    campaignSlug: text("contentAttribution", "campaignSlug", 30, "Campaign Slug", "Attribution campaign slug, e.g. auto."),
    utmSource: text("contentAttribution", "utmSource", 40, "UTM Source", ""),
    utmMedium: text("contentAttribution", "utmMedium", 50, "UTM Medium", ""),
    utmCampaign: text("contentAttribution", "utmCampaign", 60, "UTM Campaign", ""),
    utmContent: text("contentAttribution", "utmContent", 70, "UTM Content", ""),
    utmTerm: text("contentAttribution", "utmTerm", 80, "UTM Term", ""),
    passQueryParams: select("contentAttribution", "passQueryParams", 90, "Pass Page Query Params", "Forward the page's query parameters.", TRI_STATE),
    params: text("contentAttribution", "params", 100, "Extra Params", "A query string that prefills the form, e.g. service_type=permanent_architectural_lighting&city=austin."),
  };
}

function compositeGroup(panel, priority, groupName, groupLabel) {
  return {
    panel,
    priority,
    groupName,
    multiElements: true,
    component: { name: "divi/composite", props: { groupLabel } },
  };
}

const MODES = {
  inline: { title: "FormVue Inline Button", titles: "FormVue Inline Buttons", button: true },
  modal: { title: "FormVue Modal", titles: "FormVue Modals", button: true },
  contact: { title: "FormVue Contact Form", titles: "FormVue Contact Forms", button: false },
  content: { title: "FormVue Content Coupon", titles: "FormVue Content Coupons", button: false },
};

export function buildMetadata(mode) {
  const cfg = MODES[mode];
  const items = { ...connectionFields(mode) };
  const groups = {
    contentConnection: compositeGroup("content", 5, "contentConnection", "Form"),
    contentAttribution: compositeGroup("content", 90, "contentAttribution", "Attribution & Tracking"),
  };

  if (cfg.button) {
    Object.assign(items, buttonContentFields(), buttonDesignFields(mode));
    groups.contentButton = compositeGroup("content", 10, "contentButton", "Button");
    groups.designButton = compositeGroup("design", 10, "designButton", "Button Style");
  }
  Object.assign(items, attributionFields());

  return {
    name: `formvue/${mode}`,
    d4Shortcode: "",
    title: cfg.title,
    titles: cfg.titles,
    moduleClassName: `formvue_${mode}_module`,
    moduleOrderClassName: `formvue_${mode}_module`,
    category: "module",
    attributes: {
      module: {
        type: "object",
        selector: "{{selector}}",
        settings: {
          meta: { adminLabel: {} },
        },
      },
      fv: {
        type: "object",
        settings: {
          innerContent: {
            groupType: "group-items",
            items,
          },
        },
      },
    },
    settings: {
      content: "auto",
      design: "auto",
      advanced: "auto",
      groups,
    },
  };
}

export const MODE_NAMES = Object.keys(MODES);
export const TEXT_DOMAIN = TD;
