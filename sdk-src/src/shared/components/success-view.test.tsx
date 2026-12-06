// @vitest-environment happy-dom

import { render } from "preact";
import { afterEach, describe, expect, it } from "vitest";

import { SuccessView } from "./success-view.js";

describe("SuccessView", () => {
  const root = document.createElement("div");

  afterEach(() => render(null, root));

  it("shows the SMS steps when the embed texts the visitor", () => {
    render(<SuccessView name="Ana" onResend={() => {}} />, root);
    expect(root.textContent).toContain("Two more steps for your free quote.");
    expect(root.textContent).toContain("Open the link in your SMS");
  });

  it("shows only a thank-you when the embed does not text the visitor", () => {
    render(<SuccessView name="Ana" onResend={() => {}} smsSent={false} />, root);
    expect(root.textContent).toContain("Thanks, Ana!");
    expect(root.textContent).toContain("We'll be in touch shortly.");
    expect(root.textContent).not.toContain("SMS");
    expect(root.querySelector("a")).toBeNull();
  });
});
