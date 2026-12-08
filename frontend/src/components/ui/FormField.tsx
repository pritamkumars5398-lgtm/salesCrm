"use client";

import React, { forwardRef, useId } from "react";

type FieldAs = "input" | "textarea" | "select";

type SharedProps = {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  /** Left adornment inside the control (e.g. country code). */
  prefix?: React.ReactNode;
  /** Right adornment inside the control (e.g. eye toggle). */
  suffix?: React.ReactNode;
  className?: string;
  fieldClassName?: string;
  style?: React.CSSProperties;
  /** Soft / compact height - default true. */
  compact?: boolean;
};

type InputProps = SharedProps &
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "prefix" | "size"> & {
    as?: "input";
  };

type TextareaProps = SharedProps &
  Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "prefix"> & {
    as: "textarea";
  };

type SelectProps = SharedProps &
  Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "prefix" | "size"> & {
    as: "select";
    children: React.ReactNode;
  };

export type FormFieldProps = InputProps | TextareaProps | SelectProps;

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

const FormField = forwardRef<
  HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  FormFieldProps
>(function FormField(props, ref) {
  const {
    label,
    hint,
    error,
    prefix,
    suffix,
    className,
    fieldClassName,
    style,
    compact = true,
    as = "input",
    id: idProp,
    ...rest
  } = props as FormFieldProps & { as?: FieldAs };

  const autoId = useId();
  const id = idProp ?? autoId;
  const hasChrome = Boolean(prefix || suffix);
  const controlClass = cx(
    "form-input",
    compact && "form-input--compact",
    hasChrome && "form-input--bare",
    fieldClassName
  );

  let control: React.ReactNode;

  if (as === "textarea") {
    const ta = rest as React.TextareaHTMLAttributes<HTMLTextAreaElement>;
    control = (
      <textarea
        id={id}
        ref={ref as React.Ref<HTMLTextAreaElement>}
        className={controlClass}
        {...ta}
      />
    );
  } else if (as === "select") {
    const sel = rest as React.SelectHTMLAttributes<HTMLSelectElement> & {
      children?: React.ReactNode;
    };
    control = (
      <select
        id={id}
        ref={ref as React.Ref<HTMLSelectElement>}
        className={controlClass}
        {...sel}
      >
        {sel.children}
      </select>
    );
  } else {
    const inp = rest as React.InputHTMLAttributes<HTMLInputElement>;
    control = (
      <input
        id={id}
        ref={ref as React.Ref<HTMLInputElement>}
        className={controlClass}
        {...inp}
      />
    );
  }

  return (
    <div className={cx("form-field", className)} style={style}>
      {label != null && label !== false && (
        <label className="form-field__label" htmlFor={id}>
          {label}
        </label>
      )}

      {hasChrome ? (
        <div
          className={cx(
            "form-input",
            compact && "form-input--compact",
            "form-input--shell",
            Boolean(error) && "form-input--error"
          )}
        >
          {prefix != null && <div className="form-input__prefix">{prefix}</div>}
          {control}
          {suffix != null && <div className="form-input__suffix">{suffix}</div>}
        </div>
      ) : (
        control
      )}

      {error ? (
        <p className="form-field__error">{error}</p>
      ) : hint ? (
        <p className="form-field__hint">{hint}</p>
      ) : null}
    </div>
  );
});

export default FormField;
