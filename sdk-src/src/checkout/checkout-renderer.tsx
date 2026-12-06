import { render } from "preact";
import { useRef } from "preact/hooks";
import type { ContactConfig } from "../shared/types.js";
import { trackImpression } from "../shared/tracking.js";
import { CheckoutForm } from "./checkout-form.js";
import css from "../styles/tailwind.css?inline";
import checkoutCss from "./checkout.css?inline";

function CheckoutRoot({ config }: { config: ContactConfig }) {
  const containerRef = useRef<HTMLDivElement>(null);

  return (
    <div ref={containerRef} class="fvc">
      <CheckoutForm config={config} containerRef={containerRef} />
    </div>
  );
}

export function renderCheckout(hostEl: HTMLElement, config: ContactConfig): void {
  let shadow = hostEl.shadowRoot;
  if (shadow) {
    shadow.innerHTML = "";
  } else {
    shadow = hostEl.attachShadow({ mode: "open" });
  }

  const style = document.createElement("style");
  style.textContent = css + checkoutCss;
  shadow.appendChild(style);

  const root = document.createElement("div");
  root.style.fontFamily = "system-ui, -apple-system, sans-serif";
  shadow.appendChild(root);

  render(<CheckoutRoot config={config} />, root);

  (hostEl as any).__fvUnmount = () => render(null, root);
  if (!config.preview) {
    trackImpression(config.embedApiUrl, config.formId, config.embed, config.attribution, hostEl);
  }
}
