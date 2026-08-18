import type { ComponentChildren } from "preact";
import { useRef } from "preact/hooks";
import { useForm, Form, Field, getErrors, validate } from "@formisch/preact";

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

  // Anchored on the fields container, not the <form>: formisch's `Form` spreads
  // incoming props and then sets its own `ref`, so a ref passed to it is
  // silently dropped. Every field (consent included) lives inside this wrapper.
  const fieldsRef = useRef<HTMLDivElement>(null);

  // Reading these signals during render subscribes the component, so the
  // message appears and clears as the visitor fixes the fields.
  const isInvalidAfterSubmit = form.isSubmitted.value && !form.isValid.value;

  /**
   * Bring the first incomplete field into view after a rejected submit.
   *
   * Formisch already focuses it, but a bare `.focus()` scrolls the input to the
   * very top edge of the viewport, so the label above it is clipped and the page
   * barely appears to react to the tap. Measured against the live bundle from a
   * button-in-view scroll position: the page moved 31px and left the field flush
   * at top:0 with its label at -24. Centering puts the label, the input, and the
   * error on screen together.
   *
   * Driven off the submit event rather than the form's `isSubmitting` signal:
   * that signal is set and cleared within one `handleSubmit` call and a signal
   * effect never observes the intermediate `true` (verified against the built
   * bundle). The event also fires on every tap, so a visitor who taps twice gets
   * pulled back to the problem both times instead of only the first.
   *
   * We re-run `validate` rather than reading errors straight away because
   * formisch validates asynchronously — awaiting our own call is deterministic
   * where a fixed timeout would be a race. It is idempotent: it sets the same
   * errors formisch's own pass sets, and does not move focus.
   */
  function revealFirstInvalidField() {
    void validate(form).then((result) => {
      if (result.success) return;

      const names = [...fields.map((f) => f.name), ...(hasConsent ? ["_consent"] : [])];
      const firstInvalid = names.find((name) => getErrors(form, { path: [name] as any }));
      if (!firstInvalid) return;

      // A frame later the error text has been painted, so the field's final
      // height is what we centre against.
      requestAnimationFrame(() => {
        fieldsRef.current
          ?.querySelector<HTMLElement>(`[data-fv-field="${CSS.escape(firstInvalid)}"]`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    });
  }

  return (
    <Form of={form} id={formId} onSubmitCapture={revealFirstInvalidField} onSubmit={(output) => onSubmit(output as Record<string, any>, fields)} class={formClass ?? "flex flex-col gap-4 px-6 pt-5 pb-6 font-theme"}>
      {header}
      <div ref={fieldsRef} class="flex flex-wrap gap-x-3 gap-y-4">
        {fields.map((field, index) => (
          <Field of={form} path={[field.name] as any} key={field.name}>
            {(fieldStore) => (
              <FieldRenderer
                field={field}
                input={fieldStore.input}
                errors={fieldStore.errors}
                props={fieldStore.props as FieldProps}
                disabled={submitting}
                form={form}
                isLast={index === fields.length - 1}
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

      {/*
        The submit button lives outside this form (each mode renders it in its
        own footer and wires it up with `form=`), so a rejected submit changes
        nothing next to the control the visitor actually tapped. This line sits
        directly above that footer and is the one piece of feedback that is
        guaranteed to be adjacent to the button. `role="alert"` also gives
        screen readers the announcement they were getting nothing of before.
      */}
      <div role="alert" class="empty:hidden text-[13px] text-theme-destructive text-center">
        {submitError || (isInvalidAfterSubmit && "Please complete the highlighted fields above.")}
      </div>

      {children}
    </Form>
  );
}
