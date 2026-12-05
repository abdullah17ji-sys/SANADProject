"use client";

import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp, Pencil, Trash2, X } from "lucide-react";
import { btnIcon, cx } from "@/components/courses/ui";

/**
 * Move up / move down / edit / delete buttons for one row of an ordered list
 * (quiz questions, survey questions). While `confirming`, shows the
 * "confirm delete" and cancel buttons instead. Labels come from `namespace`.
 */
export function RowActions({
  namespace,
  busy,
  confirming,
  first,
  last,
  onMove,
  onEdit,
  onAskDelete,
  onDelete,
  onCancelDelete,
}) {
  const t = useTranslations(namespace);

  if (confirming) {
    return (
      <>
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          className="inline-flex h-8 items-center rounded-lg bg-danger px-2.5 text-xs font-semibold text-danger-foreground disabled:opacity-60"
        >
          {t("confirmDelete")}
        </button>
        <button
          type="button"
          onClick={onCancelDelete}
          aria-label={t("cancel")}
          className={btnIcon}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => onMove(-1)}
        disabled={busy || first}
        aria-label={t("moveUp")}
        className={btnIcon}
      >
        <ChevronUp className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => onMove(1)}
        disabled={busy || last}
        aria-label={t("moveDown")}
        className={btnIcon}
      >
        <ChevronDown className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onEdit}
        disabled={busy}
        aria-label={t("edit")}
        className={btnIcon}
      >
        <Pencil className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onAskDelete}
        disabled={busy}
        aria-label={t("delete")}
        className={cx(btnIcon, "hover:text-danger")}
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </button>
    </>
  );
}
