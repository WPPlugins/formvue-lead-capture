import { resolveVisualizerConfig } from "../shared/config.js";
import { renderTrigger } from "./trigger-renderer.js";
import { closeVisualizer, openVisualizer } from "./visualizer-modal.js";

import type { FormVueVisualizerOptions } from "../shared/schema-types.js";

/** Options for the delegated `[data-formvue-visualizer]` trigger and `open()`. The form id comes from the embed. */
export type VisualizerOpenOptions = Partial<FormVueVisualizerOptions>;

const TRIGGER_SELECTOR = "[data-formvue-visualizer]";

let delegateOptions: VisualizerOpenOptions = {};
let delegateBound = false;

function resolve(shortId: string, options: VisualizerOpenOptions) {
  return resolveVisualizerConfig({ formId: "", ...options, id: shortId });
}

function onDocumentClick(event: MouseEvent): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const trigger = target.closest<HTMLElement>(TRIGGER_SELECTOR);
  const shortId = trigger?.getAttribute("data-formvue-visualizer")?.trim();
  if (!trigger || !shortId) return;
  event.preventDefault();
  openVisualizer(shortId, resolve(shortId, delegateOptions), trigger);
}

function bindDocument(options?: VisualizerOpenOptions): void {
  if (options) delegateOptions = options;
  if (delegateBound) return;
  delegateBound = true;
  document.addEventListener("click", onDocumentClick);
}

function isTarget(value: unknown): value is string | HTMLElement {
  return typeof value === "string" || value instanceof HTMLElement;
}

const FormVue = {
  /** Opens the visualizer for a form embed short id. */
  open(shortId: string, options: VisualizerOpenOptions = {}, trigger?: HTMLElement): void {
    if (!shortId) { console.error("FormVue: id is required"); return; }
    openVisualizer(shortId, resolve(shortId, options), trigger);
  },

  /** `bind()` listens for `[data-formvue-visualizer]` clicks document-wide; `bind(target, options)` renders a trigger. */
  bind(target?: string | HTMLElement | VisualizerOpenOptions, options?: FormVueVisualizerOptions): void {
    if (!isTarget(target)) {
      bindDocument(target);
      return;
    }
    const el = typeof target === "string" ? document.querySelector<HTMLElement>(target) : target;
    if (!el) { console.error(`FormVue: target element not found: ${target}`); return; }
    if (!options?.formId) { console.error("FormVue: formId is required"); return; }
    if (!options.id) { console.error("FormVue: id is required"); return; }
    if (el.shadowRoot) this.destroy(el);
    renderTrigger(el, resolveVisualizerConfig(options));
  },

  /** With a target, removes its trigger. Without one, closes the visualizer and stops the delegated listener. */
  destroy(target?: string | HTMLElement): void {
    if (target === undefined) {
      closeVisualizer();
      document.removeEventListener("click", onDocumentClick);
      delegateBound = false;
      delegateOptions = {};
      return;
    }
    const el = typeof target === "string" ? document.querySelector<HTMLElement>(target) : target;
    if (!el) return;
    closeVisualizer(el);
    (el as any).__fvUnmount?.();
    delete (el as any).__fvUnmount;
    if (el.shadowRoot) el.shadowRoot.innerHTML = "";
    el.style.removeProperty("display");
    el.style.removeProperty("width");
  },
};

export { FormVue };
export type { FormVueVisualizerOptions } from "../shared/schema-types.js";
export type { VisualizerConfig } from "../shared/types.js";
