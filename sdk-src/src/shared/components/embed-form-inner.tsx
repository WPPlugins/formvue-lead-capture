import type { ComponentChildren } from "preact";
import { useForm, Form, Field } from "@formisch/preact";

import { buildFormSchema } from "../validation.js";
import { FieldRenderer } from "./fields/index.js";
import { ConsentCheckbox } from "./consent-checkbox.js";
import type { FieldProps } from "./fields/shared.js";
import type { FormEmbedConfig, FormEmbedField } from "../types.js";

interface EmbedFormInnerProps {
  embedConfig: FormEmbedConfig;
  submitting: boolean;
  submitError: string;
  onSubmit: (values: Record<string, any>, fields: FormEmbedField[]) => void;
  formClass?: string;
  formId?: string;
  header?: ComponentChildren;
  children: ComponentChildren;
}

function buildInitialValues(fields: FormEmbedField[], hasConsent: boolean): Record<string, any> {
  const initial: Record<string, any> = {};
  for (const field of fields) {
    if (field.type === "checkbox") {
      initial[field.name] = false;
    } else if (field.type === "number") {
      initial[field.name] = field.defaultValue ?? "";
    } else {
      initial[field.name] = "";
    }
  }
  if (hasConsent) {
    initial._consent = false;
  }
  return initial;
}

export function EmbedFormInner({
  embedConfig,
  submitting,
  submitError,
  onSubmit,
  formClass,
  formId,
  header,
  children,
}: EmbedFormInnerProps) {
  const fields = embedConfig.screens.map((s) => s.config.field);
  const hasConsent = !!embedConfig.optInConsent;
  const consentRequired = embedConfig.optInConsentRequired === true;
  const schema = buildFormSchema(fields, hasConsent && consentRequired);

  const form = useForm({
    schema,
    initialInput: buildInitialValues(fields, hasConsent),
  });

  return (
    <Form of={form} id={formId} onSubmit={(output) => onSubmit(output as Record<string, any>, fields)} class={formClass ?? "flex flex-col gap-4 px-6 pt-5 pb-6 font-theme"}>
      {header}
      <div class="flex flex-wrap gap-x-3 gap-y-4">
        {fields.map((field) => (
          <Field of={form} path={[field.name] as any} key={field.name}>
            {(fieldStore) => (
              <FieldRenderer
                field={field}
                input={fieldStore.input}
                errors={fieldStore.errors}
                props={fieldStore.props as FieldProps}
                disabled={submitting}
                form={form}
              />
            )}
          </Field>
        ))}

        {hasConsent && (
          <Field of={form} path={["_consent"] as any} key="_consent">
            {(fieldStore) => (
              <ConsentCheckbox
                text={embedConfig.optInConsent!}
                required={consentRequired}
                input={fieldStore.input}
                errors={fieldStore.errors}
                props={fieldStore.props as FieldProps}
                disabled={submitting}
                form={form}
              />
            )}
          </Field>
        )}
      </div>

      {submitError && <div class="text-[13px] text-theme-destructive text-center">{submitError}</div>}

      {children}
    </Form>
  );
}
