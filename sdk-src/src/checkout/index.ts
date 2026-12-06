import { renderCheckout } from "./checkout-renderer.js";
import { resolveContactConfig } from "../shared/config.js";

import type { FormVueCheckoutOptions } from "../shared/schema-types.js";

/** The checkout embed's SDK: same options and lifecycle as the contact embed. */
const FormVue = {
  render(target: string | HTMLElement, options: FormVueCheckoutOptions): void {
    const el = typeof target === "string" ? document.querySelector<HTMLElement>(target) : target;
    if (!el) { console.error(`FormVue: target element not found: ${target}`); return; }
    if (!options.formId) { console.error("FormVue: formId is required"); return; }
    if (!options.id) { console.error("FormVue: id is required"); return; }
    if (el.shadowRoot) this.destroy(el);

    // Never the mobile redirect: the visitor goes from this form to checkout.
    const config = resolveContactConfig({ ...options, mobileRedirect: false });
    renderCheckout(el, config);
  },

  destroy(target: string | HTMLElement): void {
    const el = typeof target === "string" ? document.querySelector<HTMLElement>(target) : target;
    if (!el) return;
    (el as any).__fvUnmount?.();
    delete (el as any).__fvUnmount;
    if (el.shadowRoot) el.shadowRoot.innerHTML = "";
  },

  update(target: string | HTMLElement, options: FormVueCheckoutOptions): void {
    this.destroy(target);
    this.render(target, options);
  },
};

export { FormVue };
export type { FormVueCheckoutOptions } from "../shared/schema-types.js";
