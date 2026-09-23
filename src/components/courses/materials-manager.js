"use client";

import { useRef, useState, useTransition } from "react";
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
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  recordMaterialAction,
  deleteMaterialAction,
  replaceMaterialAction,
  reorderMaterialsAction,
} from "@/app/dashboard/courses/actions";
import { buildStoragePath, MAX_UPLOAD_BYTES } from "@/lib/courses/validation";
import { btnIcon, btnPrimary, cx, formatBytes } from "@/components/courses/ui";

const ICONS = {
  pdf: FileText,
  document: FileText,
  video: Video,
  image: ImageIcon,
  presentation: Presentation,
  other: File,
};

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
  const [items, setItems] = useState(materials);
  const [uploading, setUploading] = useState([]);
  const [messages, setMessages] = useState([]);
  const [confirmId, setConfirmId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [isPending, startTransition] = useTransition();

  async function handleFiles(fileList) {
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    setMessages([]);
    const supabase = createClient();
    const problems = [];

    for (const file of files) {
      if (file.size > MAX_UPLOAD_BYTES) {
        problems.push(t("materials.tooLarge", { name: file.name }));
        continue;
      }
      setUploading((u) => [...u, file.name]);
      try {
        const path = buildStoragePath(courseId, file.name, crypto.randomUUID());
        const { error: upError } = await supabase.storage
          .from("course-materials")
          .upload(path, file, { contentType: file.type || undefined, upsert: false });
        if (upError) throw upError;

        const result = await recordMaterialAction({
          courseId,
          path,
          fileName: file.name,
          size: file.size,
          mimeType: file.type || "",
        });
        if (result?.error) throw new Error(result.error);
      } catch {
        problems.push(t("materials.uploadFailed", { name: file.name }));
      } finally {
        setUploading((u) => u.filter((n) => n !== file.name));
      }
    }

    setMessages(problems);
    if (fileInput.current) fileInput.current.value = "";
    router.refresh();
  }

  const replaceInput = useRef(null);
  const [replacingId, setReplacingId] = useState(null);

  function pickReplacement(id) {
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
    setMessages([]);
    if (file.size > MAX_UPLOAD_BYTES) {
      setMessages([t("materials.tooLarge", { name: file.name })]);
      setReplacingId(null);
      return;
    }
    setBusyId(id);
    try {
      const supabase = createClient();
      const path = buildStoragePath(courseId, file.name, crypto.randomUUID());
      const { error: upError } = await supabase.storage
        .from("course-materials")
        .upload(path, file, { contentType: file.type || undefined, upsert: false });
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
      router.refresh();
    } catch {
      setMessages([t("materials.replaceFailed", { name: file.name })]);
    } finally {
      setBusyId(null);
      setReplacingId(null);
    }
  }

  function move(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const previous = items;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
    startTransition(async () => {
      const result = await reorderMaterialsAction(
        courseId,
        next.map((m) => m.id)
      );
      if (result?.error) {
        setItems(previous);
        setMessages([t("errors." + (result.error === "stale" ? "stale" : "unknown"))]);
      }
    });
  }

  function remove(id) {
    setBusyId(id);
    startTransition(async () => {
      const result = await deleteMaterialAction(id);
      setBusyId(null);
      setConfirmId(null);
      if (result?.error) {
        setMessages([t("errors.unknown")]);
        return;
      }
      setItems((list) => list.filter((m) => m.id !== id));
      router.refresh();
    });
  }

  const isUploading = uploading.length > 0;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="materials-heading" className="text-base font-semibold text-ink">
            {t("materials.title")}
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-muted">{t("materials.subtitle")}</p>
        </div>
        <input
          ref={fileInput}
          id="material-files"
          type="file"
          multiple
          className="sr-only"
          onChange={(e) => handleFiles(e.target.files)}
          disabled={isUploading}
        />
        <input
          ref={replaceInput}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => handleReplace(e.target.files)}
        />
        <label
          htmlFor="material-files"
          className={cx(btnPrimary, "cursor-pointer", isUploading && "pointer-events-none opacity-50")}
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          {t("materials.upload")}
        </label>
      </div>

      <div aria-live="polite" className="empty:hidden mt-4 space-y-2">
        {uploading.map((name) => (
          <p key={name} className="flex items-center gap-2 text-[13px] text-ink-soft">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t("materials.uploading", { name })}
          </p>
        ))}
        {messages.map((m, i) => (
          <p key={i} role="alert" className="text-[13px] text-danger">
            {m}
          </p>
        ))}
      </div>

      {items.length === 0 && !isUploading ? (
        <p className="mt-6 rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-ink-muted">
          {t("materials.empty")}
        </p>
      ) : (
        <ol className="mt-4 divide-y divide-border rounded-xl border border-border">
          {items.map((m, i) => {
            const Icon = ICONS[m.type] ?? File;
            const confirming = confirmId === m.id;
            return (
              <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                <span className="w-5 shrink-0 text-center text-[12px] tabular-nums text-ink-faint">{i + 1}</span>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-paper-sunken text-ink-soft">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink" title={m.title}>
                    {m.title}
                  </p>
                  <p className="text-[12px] text-ink-muted">
                    {t(`materials.types.${m.type}`)}
                    {m.sizeBytes != null ? ` · ${formatBytes(m.sizeBytes, locale)}` : ""}
                  </p>
                </div>

                {confirming ? (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => remove(m.id)}
                      disabled={busyId === m.id}
                      autoFocus
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-danger px-3 text-[13px] font-semibold text-danger-foreground disabled:opacity-50"
                    >
                      {busyId === m.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                      {t("materials.confirmDelete")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(null)}
                      disabled={busyId === m.id}
                      className="inline-flex h-8 items-center rounded-lg px-2.5 text-[13px] text-ink-soft hover:bg-paper-sunken"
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
                      disabled={i === 0 || isPending}
                      className={btnIcon}
                      aria-label={`${t("materials.moveUp")}: ${m.title}`}
                      title={t("materials.moveUp")}
                    >
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(i, 1)}
                      disabled={i === items.length - 1 || isPending}
                      className={btnIcon}
                      aria-label={`${t("materials.moveDown")}: ${m.title}`}
                      title={t("materials.moveDown")}
                    >
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => pickReplacement(m.id)}
                      disabled={busyId === m.id || isPending}
                      className={btnIcon}
                      aria-label={`${t("materials.replace")}: ${m.title}`}
                      title={t("materials.replace")}
                    >
                      {busyId === m.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(m.id)}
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
    </div>
  );
}
