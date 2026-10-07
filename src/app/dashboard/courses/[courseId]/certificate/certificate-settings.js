"use client";

/* eslint-disable @next/next/no-img-element -- signature images come from Storage at any size */

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  Award,
  ExternalLink,
  ImagePlus,
  Loader2,
  PenLine,
  RotateCcw,
  ShieldX,
  Trash2,
  Users,
} from "lucide-react";
import {
  disableCertificatesAction,
  removeSignatureAction,
  saveCertificateSettingsAction,
  setCertificateStatusAction,
  setSignatureAction,
} from "@/app/dashboard/courses/[courseId]/certificate/actions";
import { SectionCard } from "@/components/courses/section-card";
import {
  btnSecondary,
  cx,
  formatDate,
  input,
  label,
} from "@/components/courses/ui";
import {
  buildLogoPath,
  LOGO_TYPES,
  logoError,
} from "@/lib/academies/validation";
import { CERTIFICATE_LIMITS } from "@/lib/certificates/validation";
import { createClient } from "@/lib/supabase/client";

const primaryBtn =
  "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-primary px-5 text-sm font-medium text-primary-foreground shadow-soft transition-opacity hover:opacity-90 disabled:opacity-60";

const KNOWN_ERRORS = [
  "invalid",
  "unauthenticated",
  "forbidden",
  "not_found",
  "upload_failed",
  "logo_type",
  "logo_size",
];

function CertificateAlert({ error }) {
  const t = useTranslations("Certificates");
  if (!error) return null;
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
    >
      {t("errors." + (KNOWN_ERRORS.includes(error) ? error : "unknown"))}
    </div>
  );
}

export function CertificateSettings({ data }) {
  return (
    <div className="space-y-6">
      <SettingsCard data={data} />
      {data.template ? <SignatureCard data={data} /> : null}
      <IssuedCard data={data} />
    </div>
  );
}

/* ---------------------------------------------------------------- criteria */

function Checkbox({ name, defaultChecked, children, hint, disabled }) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-border px-4 py-3 text-sm text-ink hover:bg-paper-sunken">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        disabled={disabled}
        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
      />
      <span>
        <span className="block font-medium">{children}</span>
        {hint ? (
          <span className="mt-0.5 block text-[12px] text-ink-muted">
            {hint}
          </span>
        ) : null}
      </span>
    </label>
  );
}

function SettingsCard({ data }) {
  const t = useTranslations("Certificates");
  const [state, formAction, pending] = useActionState(
    saveCertificateSettingsAction,
    {},
  );
  const [offState, offAction, turningOff] = useActionState(
    disableCertificatesAction,
    {},
  );
  const [, startTransition] = useTransition();
  const tpl = data.template;
  const on = Boolean(tpl);
  const err = (name) =>
    state?.fields?.[name] ? t(`fields.${state.fields[name]}`) : null;

  // Submitted by hand: React 19 resets a form after a function action.
  function submit(e) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => formAction(fd));
  }

  return (
    <SectionCard
      icon={Award}
      title={t("title")}
      subtitle={on ? t("subtitleOn") : t("subtitleOff")}
      action={
        <span
          className={cx(
            "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
            on ? "bg-success/15 text-success" : "bg-paper-sunken text-ink-soft",
          )}
        >
          {on ? t("statusOn") : t("statusOff")}
        </span>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-5">
        <input type="hidden" name="courseId" value={data.courseId} />

        <fieldset className="space-y-2.5">
          <legend className={label}>{t("criteriaLabel")}</legend>
          <Checkbox
            name="requireMaterials"
            defaultChecked={tpl ? tpl.requireMaterials : true}
            disabled={pending}
            hint={t("materialsHint")}
          >
            {t("requireMaterials")}
          </Checkbox>
          <Checkbox
            name="requireSurvey"
            defaultChecked={tpl ? tpl.requireSurvey : false}
            disabled={pending}
            hint={t("surveyHint")}
          >
            {t("requireSurvey")}
          </Checkbox>
          <div className="rounded-xl border border-border px-4 py-3">
            <label
              htmlFor="min-quiz-score"
              className="block text-sm font-medium text-ink"
            >
              {t("minQuizScore")}
            </label>
            <p className="mt-0.5 text-[12px] text-ink-muted">
              {t("minQuizScoreHint")}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <div className="w-32">
                <input
                  id="min-quiz-score"
                  name="minQuizScore"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  defaultValue={tpl?.minQuizScore ?? ""}
                  placeholder={t("noMinimum")}
                  disabled={pending}
                  aria-invalid={err("minQuizScore") ? true : undefined}
                  className={cx(input, "h-10")}
                />
              </div>
              <span className="text-sm text-ink-muted">%</span>
            </div>
            {err("minQuizScore") ? (
              <p className="mt-1.5 text-[13px] text-danger">
                {err("minQuizScore")}
              </p>
            ) : null}
          </div>
        </fieldset>

        <div>
          <label htmlFor="instructor-name" className={label}>
            {t("instructorName")}
          </label>
          <input
            id="instructor-name"
            name="instructorName"
            defaultValue={tpl?.instructorName ?? ""}
            maxLength={CERTIFICATE_LIMITS.instructorNameMax}
            placeholder={t("instructorNamePlaceholder")}
            disabled={pending}
            aria-invalid={err("instructorName") ? true : undefined}
            className={cx(input, "h-10 sm:max-w-sm")}
          />
          <p className="mt-1.5 text-[12px] text-ink-muted">
            {t("instructorNameHint")}
          </p>
        </div>

        <CertificateAlert
          error={state?.error && !state?.fields ? state.error : null}
        />
        {state?.ok ? (
          <p role="status" className="text-[13px] text-success">
            {t("saved")}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={pending} className={primaryBtn}>
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            {on ? t("save") : t("enable")}
          </button>
        </div>
      </form>

      {on ? (
        <form
          action={offAction}
          className="mt-5 border-t border-border/60 pt-4"
        >
          <input type="hidden" name="courseId" value={data.courseId} />
          <CertificateAlert error={offState?.error} />
          <button
            type="submit"
            disabled={turningOff}
            className="inline-flex items-center gap-2 text-[13px] font-medium text-ink-soft hover:text-danger disabled:opacity-60"
          >
            {turningOff ? (
              <Loader2
                className="h-3.5 w-3.5 animate-spin"
                aria-hidden="true"
              />
            ) : null}
            {t("disable")}
          </button>
          <p className="mt-1 text-[12px] text-ink-muted">{t("disableHint")}</p>
        </form>
      ) : null}
    </SectionCard>
  );
}

/* --------------------------------------------------------------- signature */

function SignatureCard({ data }) {
  const t = useTranslations("Certificates");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(null);
  const url = data.template.signatureUrl;

  function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = logoError(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    startTransition(async () => {
      // The browser uploads into the academy's branding folder (only the
      // owner may write there), then the Server Action records it.
      const path = buildLogoPath(
        data.academyId,
        file.type,
        crypto.randomUUID(),
      );
      const { error: upError } = await createClient()
        .storage.from("academy-branding")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upError) {
        setError("upload_failed");
        return;
      }
      const result = await setSignatureAction(data.courseId, path);
      if (result?.error) setError("upload_failed");
    });
  }

  function onRemove() {
    setError(null);
    startTransition(async () => {
      const result = await removeSignatureAction(data.courseId);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <SectionCard
      icon={PenLine}
      title={t("signatureTitle")}
      subtitle={t("signatureSubtitle")}
    >
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-24 w-56 items-center justify-center rounded-2xl border border-dashed border-border bg-paper-sunken/50 p-2">
          {url ? (
            <img
              src={url}
              alt={t("signatureAlt")}
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <span className="text-[12px] text-ink-faint">
              {t("noSignature")}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <label
            className={cx(
              btnSecondary,
              "cursor-pointer rounded-[10px]",
              pending && "pointer-events-none opacity-60",
            )}
          >
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
            )}
            {url ? t("replaceSignature") : t("uploadSignature")}
            <input
              type="file"
              accept={Object.keys(LOGO_TYPES).join(",")}
              onChange={onFile}
              disabled={pending}
              className="sr-only"
            />
          </label>
          {url ? (
            <button
              type="button"
              onClick={onRemove}
              disabled={pending}
              className={cx(btnSecondary, "rounded-[10px] hover:text-danger")}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t("removeSignature")}
            </button>
          ) : null}
        </div>
      </div>
      <p className="mt-3 text-[12px] text-ink-muted">{t("signatureHint")}</p>
      {error ? (
        <div className="mt-3">
          <CertificateAlert error={error} />
        </div>
      ) : null}
    </SectionCard>
  );
}

/* ------------------------------------------------------------------ issued */

function IssuedCard({ data }) {
  const t = useTranslations("Certificates");
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  function setStatus(id, status) {
    setError(null);
    setBusyId(id);
    startTransition(async () => {
      const result = await setCertificateStatusAction(id, status);
      if (result?.error) setError(result.error);
      setBusyId(null);
    });
  }

  return (
    <SectionCard
      icon={Users}
      title={t("issuedTitle", { count: data.issued.length })}
      subtitle={t("issuedSubtitle")}
    >
      <CertificateAlert error={error} />
      {data.issued.length === 0 ? (
        <p className="rounded-2xl bg-paper-sunken px-4 py-8 text-center text-sm text-ink-muted">
          {t("noneIssued")}
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border">
          {data.issued.map((c) => {
            const revoked = c.status === "revoked";
            const busy = pending && busyId === c.id;
            return (
              <li
                key={c.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">
                    {c.studentName || t("unnamed")}
                  </p>
                  <p className="text-[12px] text-ink-muted">
                    {formatDate(c.issueDate, locale)} ·{" "}
                    <span dir="ltr" className="font-mono">
                      {c.code}
                    </span>
                  </p>
                </div>
                <span
                  className={cx(
                    "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                    revoked
                      ? "bg-danger/10 text-danger"
                      : "bg-success/15 text-success",
                  )}
                >
                  {revoked ? t("revoked") : t("valid")}
                </span>
                <Link
                  href={`/certificates/${c.code}`}
                  target="_blank"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-primary hover:bg-primary-soft"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  {t("view")}
                </Link>
                <button
                  type="button"
                  onClick={() => setStatus(c.id, revoked ? "valid" : "revoked")}
                  disabled={pending}
                  className={cx(
                    "inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium disabled:opacity-60",
                    revoked
                      ? "text-ink-soft hover:bg-paper-sunken"
                      : "text-danger hover:bg-danger/10",
                  )}
                >
                  {busy ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : revoked ? (
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ShieldX className="h-4 w-4" aria-hidden="true" />
                  )}
                  {revoked ? t("restore") : t("revoke")}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}
