import { describe, expect, it } from "vitest";
import * as v from "valibot";

import { getFieldSchema } from "./validation.js";

describe("number field", () => {
  it("refuses a blank answer when required", () => {
    const schema = getFieldSchema("number", { required: true, fieldName: "zip" });
    expect(v.safeParse(schema, "").success).toBe(false);
    expect(v.safeParse(schema, "78701").output).toBe(78701);
  });

  it("accepts a blank answer when optional", () => {
    expect(v.safeParse(getFieldSchema("number"), "").success).toBe(true);
  });
});
