/** @jsxImportSource react */
"use client";

import { useRef, useEffect } from "react";
import { FormVue as FormVueInlineSDK } from "../inline/index.js";
import { FormVue as FormVueModalSDK } from "../modal/index.js";
import { FormVue as FormVueContactSDK } from "../contact/index.js";
import { FormVue as FormVueCheckoutSDK } from "../checkout/index.js";
import { FormVue as FormVueContentSDK } from "../content/index.js";
import { FormVue as FormVueVisualizerSDK } from "../visualizer/index.js";
import type {
  FormVueInlineOptions,
  FormVueModalOptions,
  FormVueContactOptions,
  FormVueCheckoutOptions,
  FormVueContentOptions,
  FormVueVisualizerOptions,
} from "../shared/schema-types.js";

export interface FormVueInlineProps extends Omit<FormVueInlineOptions, "formId"> {
  formId: string;
  className?: string;
  style?: React.CSSProperties;
}

export interface FormVueModalProps extends Omit<FormVueModalOptions, "formId"> {
  formId: string;
  className?: string;
  style?: React.CSSProperties;
}

export interface FormVueCheckoutProps extends Omit<FormVueCheckoutOptions, "formId"> {
  formId: string;
  className?: string;
  style?: React.CSSProperties;
}

export interface FormVueContactProps extends Omit<FormVueContactOptions, "formId"> {
  formId: string;
  className?: string;
  style?: React.CSSProperties;
}

export interface FormVueContentProps extends Omit<FormVueContentOptions, "formId"> {
  formId: string;
  className?: string;
  style?: React.CSSProperties;
}

export interface FormVueVisualizerProps extends Omit<FormVueVisualizerOptions, "formId" | "id"> {
  formId: string;
  /** Short id of the visualizer form embed. */
  id: string;
  className?: string;
  style?: React.CSSProperties;
}

function useStableCallbacks<T extends Record<string, unknown>>(options: T): T {
  const ref = useRef(options);
  ref.current = options;

  const stableCallbacks = useRef<Record<string, (...args: unknown[]) => unknown>>({});

  for (const key of Object.keys(options)) {
    if (typeof options[key] === "function") {
      if (!stableCallbacks.current[key]) {
        stableCallbacks.current[key] = (...args: unknown[]) =>
          (ref.current[key] as (...args: unknown[]) => unknown)?.(...args);
      }
    } else {
      delete stableCallbacks.current[key];
    }
  }

  return { ...options, ...stableCallbacks.current } as T;
}

function useOptionsDeps(options: Record<string, unknown>): string {
  const serializable: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(options)) {
    if (typeof value !== "function") {
      serializable[key] = value;
    }
  }
  return JSON.stringify(serializable);
}

export function FormVueInline({ className, style, ...options }: FormVueInlineProps) {
  const ref = useRef<HTMLDivElement>(null);
  const stable = useStableCallbacks(options);
  const deps = useOptionsDeps(options);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    FormVueInlineSDK.button(el, stable);

    return () => {
      FormVueInlineSDK.destroy(el);
    };
  }, [deps]);

  return <div ref={ref} className={className} style={style} />;
}

export function FormVueModal({ className, style, ...options }: FormVueModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const stable = useStableCallbacks(options);
  const deps = useOptionsDeps(options);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    FormVueModalSDK.button(el, stable);

    return () => {
      FormVueModalSDK.destroy(el);
    };
  }, [deps]);

  return <div ref={ref} className={className} style={style} />;
}

export function FormVueContact({ className, style, ...options }: FormVueContactProps) {
  const ref = useRef<HTMLDivElement>(null);
  const stable = useStableCallbacks(options);
  const deps = useOptionsDeps(options);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    FormVueContactSDK.render(el, stable);

    return () => {
      FormVueContactSDK.destroy(el);
    };
  }, [deps]);

  return <div ref={ref} className={className} style={style} />;
}

export function FormVueCheckout({ className, style, ...options }: FormVueCheckoutProps) {
  const ref = useRef<HTMLDivElement>(null);
  const stable = useStableCallbacks(options);
  const deps = useOptionsDeps(options);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    FormVueCheckoutSDK.render(el, stable);

    return () => {
      FormVueCheckoutSDK.destroy(el);
    };
  }, [deps]);

  return <div ref={ref} className={className} style={style} />;
}

export function FormVueContent({ className, style, ...options }: FormVueContentProps) {
  const ref = useRef<HTMLDivElement>(null);
  const stable = useStableCallbacks(options);
  const deps = useOptionsDeps(options);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    FormVueContentSDK.render(el, stable);

    return () => {
      FormVueContentSDK.destroy(el);
    };
  }, [deps]);

  return <div ref={ref} className={className} style={style} />;
}

/** A trigger button that opens the kitchen visualizer in a modal dialog. */
export function FormVueVisualizer({ className, style, ...options }: FormVueVisualizerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const stable = useStableCallbacks(options);
  const deps = useOptionsDeps(options);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    FormVueVisualizerSDK.bind(el, stable);

    return () => {
      FormVueVisualizerSDK.destroy(el);
    };
  }, [deps]);

  return <div ref={ref} className={className} style={style} />;
}

export type {
  FormVueInlineOptions,
  FormVueModalOptions,
  FormVueContactOptions,
  FormVueContentOptions,
  FormVueCheckoutOptions,
  FormVueVisualizerOptions,
} from "../shared/schema-types.js";
