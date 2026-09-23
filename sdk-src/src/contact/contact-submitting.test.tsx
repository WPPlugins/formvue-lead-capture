// @vitest-environment happy-dom

import { render } from "preact";
import { describe, expect, it } from "vitest";

import { ContactSubmitting } from "./contact-submitting.js";

function renderSubmitting(willRedirect = false) {
  const container = document.createElement("div");
  render(<ContactSubmitting willRedirect={willRedirect} />, container);
  return container;
}

describe("ContactSubmitting", () => {
  it("describes the SMS delivery flow by default", () => {
    const container = renderSubmitting();

    expect(container.textContent).toContain("Sending your secure link...");
    expect(container.textContent).toContain(
      "We're preparing a personalized link and sending it to your phone. This usually takes just a moment.",
    );
  });

  it("describes the quote redirect when the form will redirect", () => {
    const container = renderSubmitting(true);

    expect(container.textContent).toContain(
      "Redirecting you to complete your quote...",
    );
    expect(container.textContent).toContain(
      "We're opening your personalized quote. This usually takes just a moment.",
    );
  });
});
