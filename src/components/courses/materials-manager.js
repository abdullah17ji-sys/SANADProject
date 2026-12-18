"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  Upload,
  FileText,
  Video,
  Image as ImageIcon,
  Presentation,
  File,
  ChevronUp,
  ChevronDown,
  Trash2,
  ExternalLink,
  Loader2,
  RefreshCw,
  GripVertical,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  recordMaterialAction,
  deleteMaterialAction,
  replaceMaterialAction,
  reorderMaterialsAction,
  setMaterialAiAction,
  retryMaterialAiAction,
} from "@/app/dashboard/courses/actions";
import { MaterialAiStatus } from "@/components/courses/material-ai-status";
import { hasPendingAi } from "@/lib/courses/material-ai";
import {
  buildStoragePath,
  MAX_UPLOAD_BYTES,
  MATERIAL_TYPES,
  materialMetadataSchema,
  detectMaterialType,
  titleFromFileName,
} from "@/lib/courses/validation";
import {
  materialListItems,
  moveMaterialIds,
} from "@/lib/courses/material-list";
import {
  btnIcon,
  btnPrimary,
  btnSecondary,
  input,
  cx,
  formatBytes,
} from "@/components/courses/ui";

const ICONS = {
  pdf: FileText,
  document: FileText,
  video: Video,
  image: ImageIcon,
  presentation: Presentation,
  other: File,
};

// While a material is queued/processing, re-read the page so its AI badge updates.
const AI_POLL_MS = 5000;
// A stuck status must not refresh the page forever; reloading the page polls again.
const AI_POLL_MAX_MS = 10 * 60 * 1000;

/**
 * Upload flow:
 *   1. the browser uploads straight to Storage at `<courseId>/<random>.<ext>`
 *      (Storage RLS: only the course owner may write into that folder), then
 *   2. a Server Action records the row. If recording fails, the action deletes
 *      the uploaded object so nothing is left orphaned.
 * Uploading through a Server Action instead would hit its 1 MB body limit.
 */
export function MaterialsManager({ courseId, materials }) {
  const t = useTranslations("Courses");
  const locale = useLocale();
  const router = useRouter();
  const fileInput = useRef(null);
  const [optimisticOrder, setOptimisticOrder] = useState(null);
  const items = materialListItems(materials, optimisticOrder);
  const [selected, setSelected] = useState([]);
  const mutationLock = useRef(false);
  const dragId = useRef(null);
  const [dropId, setDropId] = useState(null);
  const [uploading, setUploading] = useState([]);
  const [messages, setMessages] = useState([]);
  const [confirmId, setConfirmId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [isPending, startTransition] = useTransition();
  const aiPending = hasPendingAi(materials);

  useEffect(() => {
    if (!aiPending) return;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > AI_POLL_MAX_MS) clearInterval(timer);
      else if (!mutationLock.current && document.visibilityState === "visible")
        router.refresh();
    }, AI_POLL_MS);
    return () => clearInterval(timer);
  }, [aiPending, router]);

  function selectFiles(fileList) {
    if (mutationLock.current || isPending) return;
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    setMessages([]);
    setSelected(
      files.map((file) => ({
        id: crypto.randomUUID(),
        file,
        title: titleFromFileName(file.name),
        type: detectMaterialType(file.name, file.type),
      })),
    );
    if (fileInput.current) fileInput.current.value = "";
  }

  async function handleFiles(event) {
    event.preventDefault();
    if (mutationLock.current || isPending || !selected.length) return;
    if (
      selected.some((entry) => !materialMetadataSchema.safeParse(entry).success)
    ) {
      setMessages([t("materials.invalidMetadata")]);
      return;
    }
    mutationLock.current = true;
    setBusyId("upload");
    setMessages([]);
    const problems = [];
    const failed = [];

    for (const entry of selected) {
      const { file, title, type } = entry;
      if (file.size > MAX_UPLOAD_BYTES) {
        problems.push(t("materials.tooLarge", { name: file.name }));
        failed.push(entry);
        continue;
      }
      setUploading((u) => [...u, file.name]);
      try {
        const supabase = createClient();
        const path = buildStoragePath(courseId, file.name, crypto.randomUUID());
        const { error: upError } = await supabase.storage
          .from("course-materials")
          .upload(path, file, {
            contentType: file.type || undefined,
            upsert: false,
          });
        if (upError) throw upError;

        const result = await recordMaterialAction({
          courseId,
          path,
          fileName: file.name,
          title: title.trim(),
          type,
          size: file.size,
          mimeType: file.type || "",
        });
        if (result?.error) throw new Error(result.error);
      } catch {
        problems.push(t("materials.uploadFailed", { name: file.name }));
        failed.push(entry);
      } finally {
        setUploading((u) => u.filter((n) => n !== file.name));
      }
    }

    setMessages(problems);
    setSelected(failed);
    setBusyId(null);
    mutationLock.current = false;
    startTransition(() => router.refresh());
  }

  const replaceInput = useRef(null);
  const [replacingId, setReplacingId] = useState(null);

  function pickReplacement(id) {
    if (mutationLock.current || isPending) return;
    setReplacingId(id);
    replaceInput.current?.click();
  }

  async function handleReplace(fileList) {
    const file = fileList?.[0];
    const id = replacingId;
    if (replaceInput.current) replaceInput.current.value = "";
    if (!file || !id) {
      setReplacingId(null);
      return;
    }
    if (mutationLock.current || isPending) return;
    setMessages([]);
    if (file.size > MAX_UPLOAD_BYTES) {
      setMessages([t("materials.tooLarge", { name: file.name })]);
      setReplacingId(null);
      return;
    }
    mutationLock.current = true;
    setBusyId(id);
    try {
      const supabase = createClient();
      const path = buildStoragePath(courseId, file.name, crypto.randomUUID());
      const { error: upError } = await supabase.storage
        .from("course-materials")
        .upload(path, file, {
          contentType: file.type || undefined,
          upsert: false,
        });
      if (upError) throw upError;
      const result = await replaceMaterialAction({
        materialId: id,
        courseId,
        path,
        fileName: file.name,
        size: file.size,
        mimeType: file.type || "",
      });
      if (result?.error) throw new Error(result.error);
      setMessages([]);
      startTransition(() => router.refresh());
    } catch {
      setMessages([t("materials.replaceFailed", { name: file.name })]);
    } finally {
      setBusyId(null);
      setReplacingId(null);
      mutationLock.current = false;
    }
  }

  function move(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    saveOrder(items[index].id, items[target].id);
  }

  function saveOrder(sourceId, targetId) {
    if (mutationLock.current || isPending) return;
    const ids = items.map((m) => m.id);
    const next = moveMaterialIds(ids, sourceId, targetId);
    if (next === ids) return;
    mutationLock.current = true;
    setMessages([]);
    setOptimisticOrder({ source: materials, ids: next });
    startTransition(async () => {
      try {
        const result = await reorderMaterialsAction(courseId, next);
        if (result?.error) throw new Error(result.error);
      } catch (error) {
        setOptimisticOrder(null);
        setMessages([
          t("errors." + (error?.message === "stale" ? "stale" : "unknown")),
        ]);
      } finally {
        // Re-read even after failure: row-by-row persistence may have partially succeeded.
        router.refresh();
        mutationLock.current = false;
      }
    });
  }

  function remove(id) {
    if (mutationLock.current || isPending) return;
    mutationLock.current = true;
    setBusyId(id);
    startTransition(async () => {
      try {
        const result = await deleteMaterialAction(id);
        if (result?.error) throw new Error(result.error);
      } catch {
        setMessages([t("errors.unknown")]);
      } finally {
        setBusyId(null);
        setConfirmId(null);
        mutationLock.current = false;
        router.refresh();
      }
    });
  }

  /** FR72 AI switch and retry: same locking and refresh as delete. */
  function runAiAction(id, action, failureKey) {
    if (mutationLock.current || isPending) return;
    mutationLock.current = true;
    setBusyId(id);
    setMessages([]);
    startTransition(async () => {
      try {
        const result = await action();
        if (result?.error) throw new Error(result.error);
      } catch {
        setMessages([t(failureKey)]);
      } finally {
        setBusyId(null);
        mutationLock.current = false;
        router.refresh();
      }
    });
  }

  const isUploading = uploading.length > 0;
  const busy = Boolean(busyId) || isPending;

  return (
    <section aria-labelledby="materials-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="materials-heading" className="font-display text-3xl text-ink">
            {t("materials.title")}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">
            {t("materials.subtitle")}
          </p>
        </div>
        <input
          ref={fileInput}
          id="material-files"
          type="file"
          multiple
          className="sr-only"
          onChange={(e) => selectFiles(e.target.files)}
          disabled={busy}
        />
        <input
          ref={replaceInput}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => handleReplace(e.target.files)}
          disabled={busy}
        />
        <label
          htmlFor="material-files"
          className={cx(
            btnPrimary,
            "cursor-pointer",
            busy && "pointer-events-none opacity-50",
          )}
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          {t("materials.selectFiles")}
        </label>
      </div>

      {selected.length ? (
        <form
          onSubmit={handleFiles}
          className="mt-6 space-y-3 rounded-3xl border border-border bg-paper-raised p-5"
        >
          <h3 className="text-lg font-bold text-ink">
            {t("materials.review")}
          </h3>
          {selected.map((entry) => (
            <fieldset
              key={entry.id}
              disabled={busy}
              className="grid min-w-0 gap-3 rounded-2xl bg-paper-sunken p-4 sm:grid-cols-2"
            >
              <legend className="sr-only">{entry.file.name}</legend>
              <p className="text-sm break-all text-ink-muted sm:col-span-2">
                <bdi>{entry.file.name}</bdi> -{" "}
                <bdi>{formatBytes(entry.file.size, locale)}</bdi>
              </p>
              <label className="text-sm font-bold text-ink">
                {t("materials.titleLabel")}
                <input
                  className={cx(input, "mt-1.5 font-normal")}
                  required
                  maxLength={200}
                  value={entry.title}
                  onChange={(e) =>
                    setSelected((list) =>
                      list.map((item) =>
                        item.id === entry.id
                          ? { ...item, title: e.target.value }
                          : item,
                      ),
                    )
                  }
                />
              </label>
              <label className="text-sm font-bold text-ink">
                {t("materials.typeLabel")}
                <select
                  className={cx(input, "mt-1.5 font-normal")}
                  value={entry.type}
                  onChange={(e) =>
                    setSelected((list) =>
                      list.map((item) =>
                        item.id === entry.id
                          ? { ...item, type: e.target.value }
                          : item,
                      ),
                    )
                  }
                >
                  {MATERIAL_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`materials.types.${type}`)}
                    </option>
                  ))}
                </select>
              </label>
              {entry.file.size > MAX_UPLOAD_BYTES ? (
                <p className="text-sm text-danger sm:col-span-2">
                  {t("materials.tooLarge", { name: entry.file.name })}
                </p>
              ) : null}
            </fieldset>
          ))}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={btnPrimary}>
              {t("materials.uploadReviewed")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setSelected([])}
              className={btnSecondary}
            >
              {t("form.cancel")}
            </button>
          </div>
        </form>
      ) : null}

      <div aria-live="polite" className="mt-4 space-y-2 empty:hidden">
        {uploading.map((name) => (
          <p
            key={name}
            className="flex items-center gap-2 text-sm text-ink-soft"
          >
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t("materials.uploading", { name })}
          </p>
        ))}
        {messages.map((m, i) => (
          <p key={i} role="alert" className="text-sm text-danger">
            {m}
          </p>
        ))}
      </div>

      {items.length === 0 && !isUploading ? (
        <label
          htmlFor="material-files"
          className={cx(
            "mt-6 flex min-h-11 cursor-pointer flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-border-strong px-6 py-10 text-center text-base text-ink-soft hover:bg-paper-sunken",
            busy && "pointer-events-none opacity-50",
          )}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Upload className="h-5 w-5" aria-hidden="true" />
          </span>
          {t("materials.empty")}
        </label>
      ) : (
        <ol className="mt-6 space-y-3">
          {items.map((m, i) => {
            const Icon = ICONS[m.type] ?? File;
            const confirming = confirmId === m.id;
            return (
              <li
                key={m.id}
                onDragOver={(event) => {
                  if (busy || !dragId.current) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  setDropId(m.id);
                }}
                onDrop={(event) => {
                  if (busy || !dragId.current) return;
                  event.preventDefault();
                  const sourceId = dragId.current;
                  dragId.current = null;
                  setDropId(null);
                  saveOrder(sourceId, m.id);
                }}
                className={cx(
                  "flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-paper-raised px-4 py-3 sm:flex-nowrap",
                  dropId === m.id && "border-primary bg-primary-soft",
                )}
              >
                <span
                  draggable={!busy}
                  title={t("materials.drag")}
                  aria-label={t("materials.drag")}
                  onDragStart={(event) => {
                    if (busy || mutationLock.current) {
                      event.preventDefault();
                      return;
                    }
                    dragId.current = m.id;
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", m.id);
                  }}
                  onDragEnd={() => {
                    dragId.current = null;
                    setDropId(null);
                  }}
                  className={cx(
                    "shrink-0 text-ink-muted",
                    busy ? "opacity-50" : "cursor-grab active:cursor-grabbing",
                  )}
                >
                  <GripVertical className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="w-8 shrink-0 text-center text-3xl font-light text-ink tabular-nums rtl:font-normal">
                  {i + 1}
                </span>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3
                    dir="auto"
                    className="truncate text-lg font-bold text-ink"
                    title={m.title}
                  >
                    {m.title}
                  </h3>
                  <p className="text-sm text-ink-muted">
                    {t(`materials.types.${m.type}`)}
                    {m.sizeBytes != null ? (
                      <>
                        {" - "}
                        <bdi>{formatBytes(m.sizeBytes, locale)}</bdi>
                      </>
                    ) : null}
                  </p>
                  {m.ai ? (
                    <MaterialAiStatus
                      title={m.title}
                      ai={m.ai}
                      disabled={busy}
                      onToggle={(enabled) =>
                        runAiAction(
                          m.id,
                          () => setMaterialAiAction(m.id, enabled),
                          "materials.ai.toggleFailed",
                        )
                      }
                      onRetry={() =>
                        runAiAction(
                          m.id,
                          () => retryMaterialAiAction(m.id),
                          "materials.ai.retryFailed",
                        )
                      }
                    />
                  ) : null}
                </div>

                {confirming ? (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => remove(m.id)}
                      disabled={busy}
                      autoFocus
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-danger px-4 text-sm font-bold text-danger-foreground disabled:opacity-50"
                    >
                      {busyId === m.id ? (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : null}
                      {t("materials.confirmDelete")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(null)}
                      disabled={busy}
                      className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-bold text-ink hover:bg-paper-sunken"
                    >
                      {t("form.cancel")}
                    </button>
                  </div>
                ) : (
                  <div className="flex shrink-0 items-center">
                    {m.url ? (
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={btnIcon}
                        aria-label={`${t("materials.open")}: ${m.title}`}
                        title={t("materials.open")}
                      >
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => move(i, -1)}
                      disabled={i === 0 || busy}
                      className={btnIcon}
                      aria-label={`${t("materials.moveUp")}: ${m.title}`}
                      title={t("materials.moveUp")}
                    >
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(i, 1)}
                      disabled={i === items.length - 1 || busy}
                      className={btnIcon}
                      aria-label={`${t("materials.moveDown")}: ${m.title}`}
                      title={t("materials.moveDown")}
                    >
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => pickReplacement(m.id)}
                      disabled={busy}
                      className={btnIcon}
                      aria-label={`${t("materials.replace")}: ${m.title}`}
                      title={t("materials.replace")}
                    >
                      {busyId === m.id ? (
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(m.id)}
                      disabled={busy}
                      className={cx(btnIcon, "hover:text-danger")}
                      aria-label={`${t("materials.delete")}: ${m.title}`}
                      title={t("materials.delete")}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
