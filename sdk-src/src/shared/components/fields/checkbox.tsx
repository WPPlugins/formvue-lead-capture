import type { ReadonlySignal } from "@preact/signals";
import type { FormStore } from "@formisch/preact";
import { setInput } from "@formisch/preact";

import { InputError } from "./input-error.js";
import type { FieldProps } from "./shared.js";
import type { FormEmbedField } from "../../types.js";

interface CheckboxProps {
  field: FormEmbedField;
  input: ReadonlySignal<any>;
  errors: ReadonlySignal<[string, ...string[]] | null>;
  props: FieldProps;
  disabled: boolean;
  form: FormStore;
}

export function Checkbox({ field, input, errors, props, disabled, form }: CheckboxProps) {
  return (
    <div class={`flex flex-col gap-1 ${field.width === "half" ? "w-[calc(50%-6px)]" : "w-full"}`} data-fv-field={field.name}>
      <label class="flex items-center gap-2 text-sm text-theme-fg cursor-pointer">
        <input
          {...props}
          type="checkbox"
          class="w-4 h-4 shrink-0 cursor-pointer"
          style={{ accentColor: "var(--fv-theme-primary, var(--fv-button-bg, #007145))" }}
          checked={input}
          disabled={disabled}
          onChange={(e: Event) => setInput(form, { path: [field.name] as any, input: (e.target as HTMLInputElement).checked })}
          aria-invalid={!!errors.value}
          aria-errormessage={`${props.name}-error`}
        />
        <span>
          {field.label}
          {field.required && <span class="text-theme-destructive"> *</span>}
        </span>
      </label>
      <InputError name={props.name} errors={errors} />
    </div>
  );
}
