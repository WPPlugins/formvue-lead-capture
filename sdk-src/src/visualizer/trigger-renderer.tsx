import { render } from "preact";

import { TriggerButton } from "../modal/trigger-button.js";
import type { VisualizerConfig } from "../shared/types.js";
import css from "../styles/tailwind.css?inline";
import { openVisualizer } from "./visualizer-modal.js";

export function renderTrigger(hostEl: HTMLElement, config: VisualizerConfig): void {
  if (config.trigger.width === "full") {
    hostEl.style.display = "block";
    hostEl.style.width = "100%";
  }

  let shadow = hostEl.shadowRoot;
  if (shadow) {
    shadow.innerHTML = "";
  } else {
    shadow = hostEl.attachShadow({ mode: "open" });
  }

  const style = document.createElement("style");
  style.textContent = css;
  shadow.appendChild(style);

  const root = document.createElement("div");
  root.style.fontFamily = "system-ui, -apple-system, sans-serif";
  shadow.appendChild(root);

  render(
    <TriggerButton
      config={config.trigger}
      logoUrl={config.logoUrl}
      onClick={() => openVisualizer(config.id, config, hostEl)}
    />,
    root,
  );

  (hostEl as any).__fvUnmount = () => render(null, root);
}
