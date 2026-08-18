import { describe, it, expect } from "vitest";

import { autocompleteFor, enterKeyHintFor } from "./autofill.js";
import type { FormEmbedField, FormEmbedFieldType } from "./types.js";

function field(
  name: string,
  type: FormEmbedFieldType = "text",
  label = name,
): FormEmbedField {
  return { name, type, label, width: "full", required: true };
}

describe("autocompleteFor", () => {
  it("maps the three fields the Molly Maid lander actually renders", () => {
    expect(autocompleteFor(field("first_name"))).toBe("given-name");
    expect(autocompleteFor(field("last_name"))).toBe("family-name");
    expect(autocompleteFor(field("phone", "phone"))).toBe("tel");
  });

  it("normalizes the separator and casing styles a form builder produces", () => {
    for (const name of ["first_name", "firstName", "First Name", "FIRST-NAME", "fname"]) {
      expect(autocompleteFor(field(name))).toBe("given-name");
    }
    for (const name of ["last_name", "lastName", "Last Name", "surname", "lname"]) {
      expect(autocompleteFor(field(name))).toBe("family-name");
    }
  });

  it("prefers the field type over the name for typed fields", () => {
    // A phone field named "q3" is still a phone field.
    expect(autocompleteFor(field("q3", "phone"))).toBe("tel");
    expect(autocompleteFor(field("q4", "email"))).toBe("email");
  });

  it("falls back to the label when the name is opaque", () => {
    expect(autocompleteFor(field("q1", "text", "First Name"))).toBe("given-name");
    expect(autocompleteFor(field("field_2", "text", "Zip Code"))).toBe("postal-code");
  });

  it("does not let the bare 'name' rule swallow first/last name", () => {
    expect(autocompleteFor(field("name"))).toBe("name");
    expect(autocompleteFor(field("full_name"))).toBe("name");
    expect(autocompleteFor(field("first_name"))).toBe("given-name");
    expect(autocompleteFor(field("last_name"))).toBe("family-name");
  });

  it("maps address fields", () => {
    expect(autocompleteFor(field("address"))).toBe("address-line1");
    expect(autocompleteFor(field("street_address"))).toBe("address-line1");
    expect(autocompleteFor(field("address_2"))).toBe("address-line2");
    expect(autocompleteFor(field("city"))).toBe("address-level2");
    expect(autocompleteFor(field("state"))).toBe("address-level1");
    expect(autocompleteFor(field("zip"))).toBe("postal-code");
    expect(autocompleteFor(field("postal_code"))).toBe("postal-code");
    expect(autocompleteFor(field("company"))).toBe("organization");
  });

  it("returns undefined for fields with no contact semantics", () => {
    // undefined renders no attribute at all, which leaves the browser's own
    // heuristics working. Returning "off" here is the bug this fixes.
    expect(autocompleteFor(field("what_needs_cleaning"))).toBeUndefined();
    expect(autocompleteFor(field("square_footage", "number"))).toBeUndefined();
    expect(autocompleteFor(field("notes", "textarea"))).toBeUndefined();
  });

  it("does not claim free-text fields that merely mention a contact word", () => {
    // A prefix or substring match here would autofill the visitor's real phone
    // number or email address into a box asking for something else.
    expect(autocompleteFor(field("telephone_extension"))).toBeUndefined();
    expect(autocompleteFor(field("phone_type"))).toBeUndefined();
    expect(autocompleteFor(field("email_subject"))).toBeUndefined();
    expect(autocompleteFor(field("email_body"))).toBeUndefined();
    expect(autocompleteFor(field("cellar_access_notes"))).toBeUndefined();
    expect(autocompleteFor(field("country_music_preference"))).toBeUndefined();
    expect(autocompleteFor(field("company_size"))).toBeUndefined();
    expect(autocompleteFor(field("address_notes"))).toBeUndefined();
  });

  it("still maps the plain contact spellings", () => {
    expect(autocompleteFor(field("email"))).toBe("email");
    expect(autocompleteFor(field("Email Address"))).toBe("email");
    expect(autocompleteFor(field("telephone"))).toBe("tel");
    expect(autocompleteFor(field("mobile_number"))).toBe("tel");
    expect(autocompleteFor(field("cell"))).toBe("tel");
    expect(autocompleteFor(field("country"))).toBe("country-name");
  });

  it("never returns 'off'", () => {
    const names = ["first_name", "notes", "q1", "square_footage", "anything"];
    for (const name of names) {
      expect(autocompleteFor(field(name))).not.toBe("off");
    }
  });

  it("does not guess on a textarea even when the label looks like a name", () => {
    expect(autocompleteFor(field("first_name", "textarea"))).toBeUndefined();
  });
});

describe("enterKeyHintFor", () => {
  it("labels the last field's key 'go' and the rest 'next'", () => {
    expect(enterKeyHintFor(true)).toBe("go");
    expect(enterKeyHintFor(false)).toBe("next");
  });
});
