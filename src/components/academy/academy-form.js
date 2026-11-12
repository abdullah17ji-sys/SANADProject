"use client";

import { useAcademyLinks } from "@/components/academy/site-root-provider";
import { useActionState, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Check, ExternalLink, ImagePlus, Loader2 } from "lucide-react";
import {
  createAcademyAction,
  updateAcademyAction,
  setAcademyLogoAction,
  removeAcademyLogoAction,
  setAcademyCoverAction,
  removeAcademyCoverAction,
} from "@/app/dashboard/academy/actions";
import {
  ACADEMY_LIMITS,
  LOGO_TYPES,
  buildLogoPath,
  logoError,
} from "@/lib/academies/validation";
import { createClient } from "@/lib/supabase/client";
import {
  btnPrimary,
  btnSecondary,
  card,
  cx,
  input,
  label,
} from "@/components/courses/ui";
import { LogoEditor } from "@/components/academy/logo-editor";

/** The app's own primary color, used until the instructor picks one. */
const DEFAULT_COLOR = "#12543e";
const KNOWN_ERRORS = [
  "invalid",
  "unauthenticated",
  "forbidden",
  "not_found",
  "already_exists",
];

/**
 * The two branding images. Each is a file input named after its key plus a
 * "remove current" checkbox, uploaded by the browser and then recorded by its
 * own Server Action.
 */
const IMAGES = {
  logo: {
    removeName: "removeLogo",
    record: setAcademyLogoAction,
    remove: removeAcademyLogoAction,
    uploadFailed: "upload_failed",
    removeFailed: "remove_failed",
  },
  cover: {
    removeName: "removeCover",
    record: setAcademyCoverAction,
    remove: removeAcademyCoverAction,
    uploadFailed: "cover_upload_failed",
    removeFailed: "cover_remove_failed",
  },
};

/**
 * Uploads an image straight to Storage (the bucket only accepts the owner's
 * `<academyId>/` folder), then records it. Returns null or an error code.
 */
async function uploadImage(academyId, file, image) {
  const path = buildLogoPath(academyId, file.type, crypto.randomUUID());
  const { error } = await createClient()
    .storage.from("academy-branding")
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) return image.uploadFailed;
  const result = await image.record(academyId, path);
  return result?.error ? image.uploadFailed : null;
}

/**
 * Runs in the browser: saves the text fields through the Server Action, and
 * only after that succeeds uploads (or removes) the logo and cover. The files
 * themselves never go through the Server Action.
 */
async function submitAcademy(prev, formData) {
  const picked = Object.entries(IMAGES).map(([kind, image]) => {
    const file = formData.get(kind);
    const remove = formData.get(image.removeName) === "on";
    formData.delete(kind);
    formData.delete(image.removeName);
    const hasFile = typeof file === "object" && file !== null && file.size > 0;
    return { kind, image, file: hasFile ? file : null, remove };
  });

  const imageFields = {};
  for (const p of picked) {
    const problem = p.file ? logoError(p.file) : null;
    if (problem) imageFields[p.kind] = problem;
  }
  if (Object.keys(imageFields).length) {
    // The form remounts, dropping every chosen file — including a valid other one.
    return {
      error: "invalid",
      fields: imageFields,
      cleared: picked.filter((p) => p.file).map((p) => p.kind),
      values: {
        name: formData.get("name") ?? "",
        description: formData.get("description") ?? "",
        slug: formData.get("slug") ?? "",
        primaryColor: formData.get("primaryColor") ?? "",
        visible: formData.get("visible") === "on",
        maintenance: formData.get("maintenance") === "on",
      },
    };
  }

  const isEdit = Boolean(formData.get("academyId"));
  const result = isEdit
    ? await updateAcademyAction(prev, formData)
    : await createAcademyAction(prev, formData);
  // React resets the form after the action, which also clears the chosen files;
  // say so, or a retry would silently save without them.
  if (!result?.ok) {
    const cleared = picked.filter((p) => p.file).map((p) => p.kind);
    return cleared.length ? { ...result, cleared } : result;
  }

  const imageProblems = [];
  for (const p of picked) {
    if (p.file) {
      const problem = await uploadImage(result.id, p.file, p.image);
      if (problem) imageProblems.push(problem);
    } else if (p.remove && isEdit) {
      const removed = await p.image.remove(result.id);
      if (removed?.error) imageProblems.push(p.image.removeFailed);
    }
  }
  return imageProblems.length ? { ...result, imageProblems } : result;
}

function FieldMessage({ id, error, hint }) {
  if (error) {
    return (
      <p id={id} className="mt-1.5 text-[13px] text-danger">
        {error}
      </p>
    );
  }
  return hint ? (
    <p className="mt-1.5 text-[13px] text-ink-muted">{hint}</p>
  ) : null;
}

function Toggle({ name, defaultChecked, title, body, disabled }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        disabled={disabled}
        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
      />
      <span>
        <span className="block text-sm font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-relaxed text-ink-soft">
          {body}
        </span>
      </span>
    </label>
  );
}

/** Puts `file` (or nothing) into a file input, so the form submits it like a picked file. */
function setInputFile(inputEl, file) {
  const transfer = new DataTransfer();
  if (file) transfer.items.add(file);
  inputEl.files = transfer.files;
}

/** Per-image text and preview size. The logo keys predate the cover, hence the naming. */
const IMAGE_FIELD = {
  logo: {
    label: "form.logoLabel",
    drop: "form.logoDrop",
    hint: "form.logoHint",
    current: "form.currentLogo",
    new: "form.newLogo",
    ready: "form.logoReady",
    reselect: "fields.logoReselect",
    error: (code) => "fields." + code,
    preview: { width: 64, className: "h-16 w-16 object-contain" },
  },
  cover: {
    label: "form.coverLabel",
    drop: "form.coverDrop",
    hint: "form.coverHint",
    current: "form.currentCover",
    new: "form.newCover",
    ready: "form.coverReady",
    reselect: "fields.coverReselect",
    error: (code) => "fields." + code.replace("logo_", "cover_"),
    preview: { width: 256, className: "h-16 w-64 max-w-full object-cover" },
  },
};

/**
 * Drop zone + canvas editor. A picked or dropped image opens LogoEditor; the
 * edited file replaces the one in the hidden `kind` input, so submitAcademy
 * uploads it exactly like a picked file.
 */
function ImageField({ kind, currentUrl, pending, serverError, cleared }) {
  const t = useTranslations("Academy");
  const text = IMAGE_FIELD[kind];
  const inputId = `academy-${kind}`;
  const errorId = `academy-${kind}-error`;
  const inputRef = useRef(null);
  const [source, setSource] = useState(null);
  const [editing, setEditing] = useState(false);
  const [edited, setEdited] = useState(null);
  const [pickError, setPickError] = useState(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const url = edited?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [edited?.url]);

  function pick(file) {
    if (!file) return;
    if (!(file.type in LOGO_TYPES)) {
      setPickError("logo_type");
      setInputFile(inputRef.current, edited?.file ?? null);
      return;
    }
    setPickError(null);
    setSource(file);
    setEditing(true);
  }

  function closeEditor(file) {
    setEditing(false);
    if (file) setEdited({ file, url: URL.createObjectURL(file) });
    // Keep the input in sync with what will be uploaded, not the raw pick.
    setInputFile(inputRef.current, file ?? edited?.file ?? null);
  }

  function clear() {
    setEdited(null);
    setSource(null);
    setInputFile(inputRef.current, null);
  }

  const previewUrl = edited?.url ?? currentUrl;
  const errorCode = pickError ?? serverError;

  return (
    <>
      <label htmlFor={inputId} className={label}>
        {t(text.label)}
      </label>
      <div className="flex flex-wrap items-center gap-4">
        {previewUrl ? (
          <Image
            src={previewUrl}
            alt={t(edited ? text.new : text.current)}
            width={text.preview.width}
            height={64}
            unoptimized
            className={cx(
              "rounded-xl border border-border bg-paper",
              text.preview.className,
            )}
          />
        ) : null}
        <label
          htmlFor={inputId}
          onDragOver={(e) => {
            e.preventDefault();
            if (!pending) setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (!pending) pick(e.dataTransfer.files?.[0]);
          }}
          className={cx(
            "flex min-h-16 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-3 text-center text-sm text-ink-soft transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary",
            dragOver
              ? "border-primary bg-primary/5"
              : "border-border hover:bg-paper-sunken",
            pending && "pointer-events-none opacity-60",
          )}
        >
          <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t(text.drop)}
          <input
            ref={inputRef}
            id={inputId}
            name={kind}
            type="file"
            accept={Object.keys(LOGO_TYPES).join(",")}
            disabled={pending}
            onChange={(e) => pick(e.target.files?.[0])}
            className="sr-only"
            aria-invalid={errorCode ? true : undefined}
            aria-describedby={errorCode ? errorId : undefined}
          />
        </label>
      </div>
      {edited ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ink-soft">
          <span>{t(text.ready)}</span>
          <button
            type="button"
            onClick={() => setEditing(true)}
            disabled={pending}
            className={btnSecondary}
          >
            {t("form.logoAdjust")}
          </button>
          <button
            type="button"
            onClick={clear}
            disabled={pending}
            className={btnSecondary}
          >
            {t("form.logoClear")}
          </button>
        </div>
      ) : null}
      <FieldMessage
        id={errorId}
        error={
          errorCode
            ? t(text.error(errorCode))
            : cleared
              ? t(text.reselect)
              : null
        }
        hint={t(text.hint)}
      />
      {editing && source ? (
        <LogoEditor
          file={source}
          shape={kind}
          onCancel={() => closeEditor(null)}
          onApply={closeEditor}
        />
      ) : null}
    </>
  );
}

/**
 * FR03 (create) when `academy` is null, FR04 (update) otherwise. It stays the
 * same component across the switch, so the "created" message survives the
 * page refreshing into edit mode.
 *
 * React 19 resets a form after its action runs, so the action echoes the
 * values back and the form is re-seeded from them (keyed remount).
 */
export function AcademyForm({ academy = null, siteOrigin = "" }) {
  const { academyUrl, academyLabel } = useAcademyLinks();
  const t = useTranslations("Academy");
  const isEdit = Boolean(academy);
  const [state, formAction, pending] = useActionState(submitAcademy, {});

  const [hiddenSaveAt, setHiddenSaveAt] = useState(null);
  const showSaved = Boolean(state?.savedAt) && hiddenSaveAt !== state.savedAt;
  useEffect(() => {
    if (!state?.savedAt) return;
    const savedAt = state.savedAt;
    const id = setTimeout(() => setHiddenSaveAt(savedAt), 2500);
    return () => clearTimeout(id);
  }, [state?.savedAt]);

  const values = state?.values ?? {
    name: academy?.name ?? "",
    description: academy?.description ?? "",
    slug: academy?.slug ?? "",
    primaryColor: academy?.primaryColor ?? "",
    visible: academy?.visible ?? false,
    maintenance: academy?.maintenance ?? false,
  };
  const field = state?.fields ?? {};
  const aria = (name) =>
    field[name]
      ? { "aria-invalid": true, "aria-describedby": `academy-${name}-error` }
      : {};
  const alertCode = state?.fields ? "invalid" : (state?.error ?? null);

  return (
    <form
      key={
        state?.values
          ? JSON.stringify(state.values) + (state.savedAt ?? "")
          : "initial"
      }
      action={formAction}
      className={cx(card, "space-y-6")}
      noValidate
    >
      {isEdit ? (
        <input type="hidden" name="academyId" value={academy.id} />
      ) : null}

      {alertCode ? (
        <div
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {t(
            "errors." +
              (KNOWN_ERRORS.includes(alertCode) ? alertCode : "unknown"),
          )}
        </div>
      ) : null}

      {state?.imageProblems?.map((code) => (
        <div
          key={code}
          role="alert"
          className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-ink"
        >
          {t("errors." + code)}
        </div>
      ))}

      <section className="space-y-5">
        <h2 className="text-base font-semibold text-ink">
          {t("sections.details")}
        </h2>

        <div>
          <label htmlFor="academy-name" className={label}>
            {t("form.nameLabel")}
          </label>
          <input
            id="academy-name"
            name="name"
            required
            minLength={ACADEMY_LIMITS.nameMin}
            maxLength={ACADEMY_LIMITS.nameMax}
            defaultValue={values.name}
            placeholder={t("form.namePlaceholder")}
            disabled={pending}
            className={cx(input, "h-11")}
            {...aria("name")}
          />
          <FieldMessage
            id="academy-name-error"
            error={field.name ? t("fields.name") : null}
          />
        </div>

        <div>
          <label htmlFor="academy-description" className={label}>
            {t("form.descriptionLabel")}
          </label>
          <textarea
            id="academy-description"
            name="description"
            rows={4}
            maxLength={ACADEMY_LIMITS.descriptionMax}
            defaultValue={values.description}
            placeholder={t("form.descriptionPlaceholder")}
            disabled={pending}
            className={cx(input, "resize-y py-2.5 leading-relaxed")}
            {...aria("description")}
          />
          <FieldMessage
            id="academy-description-error"
            error={field.description ? t("fields.description") : null}
          />
        </div>

        <div>
          <label htmlFor="academy-slug" className={label}>
            {t("form.slugLabel")}
          </label>
          <input
            id="academy-slug"
            name="slug"
            required
            dir="ltr"
            minLength={ACADEMY_LIMITS.slugMin}
            maxLength={ACADEMY_LIMITS.slugMax}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            defaultValue={values.slug}
            placeholder="my-academy"
            disabled={pending}
            className={cx(input, "h-11 text-start")}
            {...aria("slug")}
          />
          <FieldMessage
            id="academy-slug-error"
            error={
              field.slug
                ? t(field.slug === "taken" ? "fields.slugTaken" : "fields.slug")
                : null
            }
            hint={t("form.slugHint")}
          />
          <p className="mt-1 text-[13px] text-ink-muted">
            {t("form.slugPreview")}{" "}
            <span dir="ltr" className="font-medium break-all text-ink-soft">
              {academyLabel(values.slug || "my-academy")}
            </span>
          </p>
          {/* The SAVED slug: the address being typed doesn't exist until the form is saved. */}
          {academy?.slug ? (
            <a
              href={academyUrl(academy.slug)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline"
            >
              {t("form.viewPublic")}
              <ExternalLink
                className="h-3.5 w-3.5 rtl:-scale-x-100"
                aria-hidden="true"
              />
            </a>
          ) : null}
        </div>
      </section>

      <section className="space-y-5 border-t border-border pt-6">
        <h2 className="text-base font-semibold text-ink">
          {t("sections.branding")}
        </h2>

        <div>
          <ImageField
            kind="cover"
            currentUrl={academy?.coverUrl ?? null}
            pending={pending}
            serverError={field.cover ?? null}
            cleared={Boolean(state?.cleared?.includes("cover"))}
          />
          {academy?.coverUrl ? (
            <label className="mt-3 inline-flex items-center gap-2 text-[13px] text-ink-soft">
              <input
                type="checkbox"
                name="removeCover"
                disabled={pending}
                className="h-4 w-4 accent-danger"
              />
              {t("form.removeCover")}
            </label>
          ) : null}
        </div>

        <div>
          <ImageField
            kind="logo"
            currentUrl={academy?.logoUrl ?? null}
            pending={pending}
            serverError={field.logo ?? null}
            cleared={Boolean(state?.cleared?.includes("logo"))}
          />
          {academy?.logoUrl ? (
            <label className="mt-3 inline-flex items-center gap-2 text-[13px] text-ink-soft">
              <input
                type="checkbox"
                name="removeLogo"
                disabled={pending}
                className="h-4 w-4 accent-danger"
              />
              {t("form.removeLogo")}
            </label>
          ) : null}
        </div>

        <div>
          <label htmlFor="academy-color" className={label}>
            {t("form.colorLabel")}
          </label>
          <input
            id="academy-color"
            name="primaryColor"
            type="color"
            defaultValue={values.primaryColor || DEFAULT_COLOR}
            disabled={pending}
            className="h-11 w-20 cursor-pointer rounded-xl border border-border bg-paper p-1"
            {...aria("primaryColor")}
          />
          <FieldMessage
            id="academy-primaryColor-error"
            error={field.primaryColor ? t("fields.primaryColor") : null}
            hint={t("form.colorHint")}
          />
        </div>
      </section>

      <section className="space-y-3 border-t border-border pt-6">
        <h2 className="text-base font-semibold text-ink">
          {t("sections.visibility")}
        </h2>
        <Toggle
          name="visible"
          defaultChecked={values.visible}
          title={t("form.visibleTitle")}
          body={t("form.visibleBody")}
          disabled={pending}
        />
        <Toggle
          name="maintenance"
          defaultChecked={values.maintenance}
          title={t("form.maintenanceTitle")}
          body={t("form.maintenanceBody")}
          disabled={pending}
        />
      </section>

      <div className="flex flex-wrap items-center gap-3 border-t border-border pt-6">
        <button type="submit" disabled={pending} className={btnPrimary}>
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          {isEdit
            ? pending
              ? t("form.saving")
              : t("form.save")
            : pending
              ? t("form.creating")
              : t("form.create")}
        </button>
        {showSaved ? (
          <span
            role="status"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-success"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            {state.created ? t("form.created") : t("form.saved")}
          </span>
        ) : null}
      </div>
    </form>
  );
}
