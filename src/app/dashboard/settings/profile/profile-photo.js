"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import {
  removeProfilePhotoAction,
  setProfilePhotoAction,
} from "@/app/dashboard/settings/actions";
import { btnSecondary, cx } from "@/components/courses/ui";
import { Avatar } from "@/components/profile/avatar";
import { ErrorAlert } from "@/components/settings/ui";
import {
  PHOTO_TYPES,
  PROFILE_PHOTO_BUCKET,
  buildPhotoPath,
  photoError,
} from "@/lib/profiles/photo";
import { createClient } from "@/lib/supabase/client";

/**
 * Upload / replace / remove the profile photo. The browser uploads straight
 * into the user's own Storage folder (the only one Storage lets them write),
 * then the Server Action records it and deletes the previous one.
 */
export function ProfilePhoto({ userId, name, photoUrl }) {
  const t = useTranslations("Settings.profile");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(null);

  function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const problem = photoError(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    startTransition(async () => {
      const path = buildPhotoPath(userId, file.type, crypto.randomUUID());
      const { error: upError } = await createClient()
        .storage.from(PROFILE_PHOTO_BUCKET)
        .upload(path, file, { contentType: file.type, upsert: false });
      if (upError) {
        setError("upload_failed");
        return;
      }
      const result = await setProfilePhotoAction(path);
      if (result?.error) setError("upload_failed");
    });
  }

  function onRemove() {
    setError(null);
    startTransition(async () => {
      const result = await removeProfilePhotoAction();
      if (result?.error) setError("upload_failed");
    });
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar url={photoUrl} name={name} className="h-20 w-20 text-xl" />
        <div className="flex flex-wrap gap-2">
          <label
            className={cx(
              btnSecondary,
              "cursor-pointer rounded-[10px] focus-within:ring-2 focus-within:ring-ring",
              pending && "pointer-events-none opacity-60",
            )}
          >
            {pending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
            )}
            {photoUrl ? t("changePhoto") : t("uploadPhoto")}
            <input
              type="file"
              accept={Object.keys(PHOTO_TYPES).join(",")}
              onChange={onFile}
              disabled={pending}
              className="sr-only"
            />
          </label>
          {photoUrl ? (
            <button
              type="button"
              onClick={onRemove}
              disabled={pending}
              className={cx(btnSecondary, "rounded-[10px] hover:text-danger")}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t("removePhoto")}
            </button>
          ) : null}
        </div>
      </div>
      <p className="mt-3 text-xs text-ink-muted">{t("photoHint")}</p>
      {error ? (
        <div className="mt-3">
          <ErrorAlert>{t(`photoErrors.${error}`)}</ErrorAlert>
        </div>
      ) : null}
    </div>
  );
}
