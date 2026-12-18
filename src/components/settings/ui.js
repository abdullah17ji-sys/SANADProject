"use client";

import { Children, cloneElement, isValidElement, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { btnPrimary, input } from "@/components/courses/ui";

export const fieldInput = input;

export function Section({ title, body, children }) {
  return (
    <section className="rounded-3xl border border-border bg-paper-raised p-6 sm:p-8">
      <h2 className="font-display text-2xl text-ink">{title}</h2>
      {body ? <p className="mt-1 text-sm text-ink-muted">{body}</p> : null}
      <div className="mt-6">{children}</div>
    </section>
  );
}

export function Field({ id, label, hint, error, children }) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = error ? errorId : hint ? hintId : undefined;
  const control = {
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
  };
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {linkControl(children, id, control)}
      {error ? (
        <p id={errorId} role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="mt-1.5 text-sm text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Adds the error/hint wiring to the control whose id matches the label: the
 * child itself, or one of its direct children when it is wrapped (a slug field
 * with a domain chip, a read-only field with a lock icon).
 */
function linkControl(children, id, extra) {
  const child = Children.only(children);
  if (!isValidElement(child)) return child;
  if (child.props.id === id) return cloneElement(child, extra);
  if (child.props.children === undefined) return child;
  return cloneElement(
    child,
    undefined,
    Children.map(child.props.children, (inner) =>
      isValidElement(inner) && inner.props.id === id
        ? cloneElement(inner, extra)
        : inner,
    ),
  );
}

/**
 * Row with a title, a description and a 44x24 switch. A real checkbox underneath,
 * so the form still posts `name=on`; aria-checked mirrors it for screen readers.
 */
export function SwitchRow({ name, title, body, defaultChecked, disabled }) {
  const [on, setOn] = useState(Boolean(defaultChecked));
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-4 py-4 first:pt-0 last:pb-0">
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold text-ink">{title}</span>
        {body ? (
          <span className="block text-sm text-ink-muted">{body}</span>
        ) : null}
      </span>
      <input
        type="checkbox"
        name={name}
        role="switch"
        aria-checked={on}
        defaultChecked={defaultChecked}
        onChange={(e) => setOn(e.target.checked)}
        disabled={disabled}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="relative h-6 w-11 shrink-0 rounded-full bg-border-strong transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-disabled:opacity-60 peer-checked:[&>span]:translate-x-5 rtl:peer-checked:[&>span]:-translate-x-5"
      >
        <span className="absolute start-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform" />
      </span>
    </label>
  );
}

export function SaveBar({ pending, saved, label, savingLabel, savedLabel }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-3 rounded-3xl border border-border bg-paper-sunken px-6 py-4">
      {/* Always mounted, so screen readers announce "Saved" when it appears. */}
      <span
        role="status"
        className="me-auto inline-flex items-center gap-1.5 text-sm font-bold text-success"
      >
        {saved && !pending ? (
          <>
            <Check className="h-4 w-4" aria-hidden="true" />
            {savedLabel}
          </>
        ) : null}
      </span>
      <button type="submit" disabled={pending} className={btnPrimary}>
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : null}
        {pending ? savingLabel : label}
      </button>
    </div>
  );
}

export function ErrorAlert({ children }) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      {children}
    </div>
  );
}
