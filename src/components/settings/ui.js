"use client";

import { Check, Loader2 } from "lucide-react";
import { btnPrimary, cx, input } from "@/components/courses/ui";

export const fieldInput = cx(input, "h-10 bg-paper-sunken/50");

export function Section({ title, body, children }) {
  return (
    <section className="shadow-soft overflow-hidden rounded-[2rem] border border-border bg-paper-raised">
      <div className="border-b border-border px-6 py-5">
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        {body ? <p className="mt-1 text-sm text-ink-muted">{body}</p> : null}
      </div>
      <div className="p-6">{children}</div>
    </section>
  );
}

export function Field({ id, label, hint, error, children }) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-[13px] font-medium text-ink"
      >
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-ink-muted">{hint}</p>
      ) : null}
    </div>
  );
}

/** Row with a title, a description and a switch (a real checkbox underneath). */
export function SwitchRow({ name, title, body, defaultChecked, disabled }) {
  return (
    <label className="flex cursor-pointer items-center gap-4 py-3 first:pt-0 last:pb-0">
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-ink">{title}</span>
        {body ? (
          <span className="block text-sm text-ink-muted">{body}</span>
        ) : null}
      </span>
      <input
        type="checkbox"
        name={name}
        role="switch"
        defaultChecked={defaultChecked}
        disabled={disabled}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="relative h-5 w-9 shrink-0 rounded-full bg-border-strong transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-checked:[&>span]:translate-x-4 rtl:peer-checked:[&>span]:-translate-x-4"
      >
        <span className="absolute start-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform" />
      </span>
    </label>
  );
}

export function SaveBar({ pending, saved, label, savingLabel, savedLabel }) {
  return (
    <div className="flex items-center gap-3">
      <button type="submit" disabled={pending} className={btnPrimary}>
        {pending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : null}
        {pending ? savingLabel : label}
      </button>
      {saved && !pending ? (
        <span
          role="status"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-success"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          {savedLabel}
        </span>
      ) : null}
    </div>
  );
}

export function ErrorAlert({ children }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      {children}
    </div>
  );
}
