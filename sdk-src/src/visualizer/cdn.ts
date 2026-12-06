import { FormVue } from "./index.js";

// Its own global: this bundle must not replace `window.FormVue` or another mode's global.
// When the script loads twice, the first copy and its listener stay in use.
if (!(window as any).FormVueVisualizerModal) {
  (window as any).FormVueVisualizerModal = FormVue;
  FormVue.bind();
}
