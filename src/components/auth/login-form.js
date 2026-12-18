"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Mail, ArrowLeft, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { GoogleIcon, WhatsappIcon } from "@/components/auth/provider-icons";
import { useReportAuthStep } from "@/components/auth/auth-split-layout";
import { CodeBoxes } from "@/components/auth/code-boxes";
import { cx } from "@/components/courses/ui";

const RESEND_SECONDS = 60;
// Authentica's code length is configured on their side, not ours — it is
// currently 4. Accept the full range the server accepts (4-8) rather than
// hardcoding a guess the provider can change without telling us.
const MAX_CODE_LENGTH = 8;
const MIN_CODE_LENGTH = 4;
const NON_DIGITS = /[^0-9]/g;

/**
 * `role` records which door the visitor came through ("student" |
 * "instructor"), or null on the neutral /login page.
 *
 * It is a LABEL, never a permission: it seeds the greeting and the default
 * landing page. Instructor authority is ownership of an academies row, checked
 * server-side under RLS.
 */
export function LoginForm({ role = null }) {
  const t = useTranslations("Auth");
  const router = useRouter();
  const searchParams = useSearchParams();

  const [step, setStep] = useState("contact"); // "contact" | "code"
  const [codeFocused, setCodeFocused] = useState(false);
  useReportAuthStep(step);
  const [channel, setChannel] = useState("email");
  const [contact, setContact] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  // OAuth failures come back to this page as ?error=. Seeded lazily on mount
  // rather than in an effect, so it stays clearable by later interactions
  // without triggering a cascading render.
  const [error, setError] = useState(() => searchParams.get("error"));
  const [cooldown, setCooldown] = useState(0);
  const codeInputRef = useRef(null);
  const contactInputRef = useRef(null);

  const next = useMemo(
    () => searchParams.get("next") || "/dashboard",
    [searchParams],
  );

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const id = setInterval(() => setCooldown((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  useEffect(() => {
    if (step === "code") codeInputRef.current?.focus();
  }, [step]);

  // A disabled field drops focus while a request runs; when it comes back with
  // an error, return focus to the field so keyboard users stay in place.
  useEffect(() => {
    if (busy || !error) return;
    (step === "code" ? codeInputRef : contactInputRef).current?.focus();
  }, [busy, error, step]);

  const errorText = error ? t("errors." + error) : null;

  const post = useCallback(async (url, payload) => {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      return { ok: res.ok, code: json?.code, redirectTo: json?.redirectTo };
    } catch {
      // fetch rejects only on network-level failure
      return { ok: false, code: "network" };
    }
  }, []);

  async function handleSend(event) {
    if (event) event.preventDefault();
    if (busy || cooldown > 0) return;
    setBusy(true);
    setError(null);

    const res = await post("/api/auth/send-otp", { contact, channel });
    setBusy(false);

    if (!res.ok) {
      setError(res.code || "provider_down");
      return;
    }
    setCode("");
    setStep("code");
    setCooldown(RESEND_SECONDS);
  }

  async function handleVerify(event) {
    if (event) event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);

    const res = await post("/api/auth/verify", {
      contact,
      channel,
      otp: code,
      next,
      role,
    });

    if (!res.ok) {
      setBusy(false);
      setError(res.code || "provider_down");
      // An expired or burned challenge cannot be retried — go back and resend.
      if (res.code === "expired") {
        setStep("contact");
        setCooldown(0);
      }
      return;
    }

    // Deliberately leave `busy` set through navigation so a double-tap cannot
    // fire a second verify against an already-consumed code.
    router.replace(res.redirectTo || "/dashboard");
    router.refresh();
  }

  async function handleOAuth(provider) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const supabase = createClient();
    // The role has to survive the round trip to the provider and back, so it
    // rides on the callback URL rather than in component state.
    const callback =
      "/auth/callback?next=" +
      encodeURIComponent(next) +
      (role ? "&as=" + encodeURIComponent(role) : "");
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin + callback },
    });
    if (oauthError) {
      setBusy(false);
      setError("oauth_failed");
    }
    // On success the browser navigates away; leave `busy` set.
  }

  const fieldClass =
    "h-12 w-full rounded-2xl border border-border-strong bg-paper px-4 text-base text-ink transition-colors placeholder:text-ink-muted disabled:opacity-60";
  const submitClass =
    "mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border-2 border-transparent bg-surface-green px-6 text-base font-bold text-white transition-colors hover:bg-green-deep disabled:opacity-50";

  const isEmail = channel === "email";
  const heading = role ? t("roles." + role + ".title") : t("signInTitle");
  const subheading = role ? t("subtitle") : t("signInSubtitle");

  return (
    <div className="w-full max-w-md">
      {step === "code" ? (
        <button
          type="button"
          onClick={() => {
            setStep("contact");
            setCode("");
            setError(null);
          }}
          disabled={busy}
          className="mb-6 inline-flex min-h-11 items-center gap-2 rounded-full text-sm font-bold text-primary transition-opacity hover:opacity-80 disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
          {isEmail ? t("changeEmail") : t("changePhone")}
        </button>
      ) : null}

      <div className="border-b-[3px] border-ink pb-5">
        <h1 className="font-display text-4xl text-ink sm:text-5xl">
          {step === "contact"
            ? heading
            : isEmail
              ? t("checkEmail")
              : t("checkWhatsapp")}
        </h1>
        <p className="mt-3 text-base text-ink-soft">
          {step === "contact" ? (
            subheading
          ) : (
            // The address reads left to right inside an Arabic sentence.
            <>
              {t("codeSentBefore")}{" "}
              <bdi dir="ltr" className="font-semibold text-ink">
                {contact}
              </bdi>
              {t("codeSentAfter")}
            </>
          )}
        </p>
      </div>

      {errorText ? (
        <div
          id="auth-error"
          role="alert"
          aria-live="assertive"
          className="mt-5 rounded-2xl border-2 border-danger bg-danger/10 px-4 py-3 text-start text-sm font-semibold text-ink"
        >
          {errorText}
        </div>
      ) : null}

      {step === "contact" ? (
        <>
          <button
            type="button"
            onClick={() => handleOAuth("google")}
            disabled={busy}
            className="mt-6 inline-flex min-h-11 w-full items-center justify-center gap-3 rounded-full border-2 border-border-strong bg-paper px-6 py-2.5 text-base font-bold text-ink transition-colors hover:bg-paper-sunken disabled:opacity-60"
          >
            <GoogleIcon className="h-4 w-4" aria-hidden="true" />
            {t("continueWithGoogle")}
          </button>

          <p id="channel-label" className="mt-6 mb-2 text-sm text-ink-muted">
            {t("getCodeBy")}
          </p>
          <div
            role="group"
            aria-labelledby="channel-label"
            className="flex gap-1 rounded-full bg-paper-sunken p-1"
          >
            {[
              { key: "email", Icon: Mail, label: t("channelEmail") },
              {
                key: "whatsapp",
                Icon: WhatsappIcon,
                label: t("channelWhatsapp"),
              },
            ].map(({ key, Icon, label }) => (
              <button
                key={key}
                type="button"
                aria-pressed={channel === key}
                onClick={() => {
                  setChannel(key);
                  setContact("");
                  setError(null);
                }}
                className={cx(
                  "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full text-sm font-bold transition-colors",
                  channel === key
                    ? "bg-ink text-paper"
                    : "text-ink-soft hover:text-ink",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSend} noValidate className="mt-6">
            <label
              htmlFor="contact"
              className="mb-2 block text-start text-sm font-bold text-ink"
            >
              {isEmail ? t("emailLabel") : t("phoneLabel")}
            </label>
            <input
              id="contact"
              ref={contactInputRef}
              name="contact"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              disabled={busy}
              required
              dir="ltr"
              type={isEmail ? "email" : "tel"}
              inputMode={isEmail ? "email" : "tel"}
              autoComplete={isEmail ? "email" : "tel"}
              placeholder={
                isEmail ? t("emailPlaceholder") : t("phonePlaceholder")
              }
              aria-invalid={errorText ? true : undefined}
              aria-describedby={
                [errorText && "auth-error", !isEmail && "phone-hint"]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              className={cx(fieldClass, "text-start")}
            />
            {isEmail ? null : (
              <p
                id="phone-hint"
                className="mt-2 text-start text-sm text-ink-muted"
              >
                {t("phoneHint")}
              </p>
            )}

            <button
              type="submit"
              disabled={busy || !contact}
              className={submitClass}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {busy ? t("sending") : t("sendCode")}
            </button>
          </form>

          {role ? null : (
            <p className="mt-6 text-sm text-ink-soft">
              {t("noAccount")}{" "}
              <Link
                href="/register"
                className="inline-flex min-h-6 items-center font-bold text-primary underline-offset-4 hover:underline"
              >
                {t("createAccount")}
              </Link>
            </p>
          )}
        </>
      ) : (
        <form onSubmit={handleVerify} className="mt-6" noValidate>
          <label htmlFor="otp" className="sr-only">
            {t("codeLabel")}
          </label>
          {/* The boxes are the look; the real input lies over them, transparent,
              so typing, paste and one-time-code autofill all still work. */}
          <div className="relative">
            <CodeBoxes value={code} focused={codeFocused && !busy} />
            <input
              id="otp"
              name="otp"
              ref={codeInputRef}
              aria-invalid={errorText ? true : undefined}
              aria-describedby={errorText ? "auth-error" : undefined}
              value={code}
              onChange={(e) =>
                setCode(
                  e.target.value
                    .replace(NON_DIGITS, "")
                    .slice(0, MAX_CODE_LENGTH),
                )
              }
              onFocus={() => setCodeFocused(true)}
              onBlur={() => setCodeFocused(false)}
              // The boxes always show the next digit, so keep the caret at the end.
              onSelect={(e) => {
                const end = e.target.value.length;
                if (e.target.selectionStart !== end) {
                  e.target.setSelectionRange(end, end);
                }
              }}
              disabled={busy}
              required
              dir="ltr"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              className="focus-inset absolute inset-0 h-full w-full rounded-2xl bg-transparent text-base text-transparent caret-transparent selection:bg-transparent"
            />
          </div>

          <button
            type="submit"
            disabled={busy || code.length < MIN_CODE_LENGTH}
            className={submitClass}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            {busy ? t("verifying") : t("verify")}
          </button>

          <p className="mt-5 text-sm text-ink-soft">
            {t("didntGetIt")}{" "}
            <button
              type="button"
              onClick={handleSend}
              disabled={busy || cooldown > 0}
              className="inline-flex min-h-6 items-center font-bold text-ink underline-offset-4 hover:underline disabled:no-underline"
            >
              {cooldown > 0
                ? t("resendAfter", { time: clock(cooldown) })
                : t("resend")}
            </button>
          </p>
          <p className="mt-2 text-sm text-ink-muted">
            {isEmail ? t("spamHint") : t("whatsappHint")}
          </p>
        </form>
      )}
    </div>
  );
}

/** 42 -> "0:42", in Latin digits like the code itself. */
function clock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return `${m}:${s}`;
}
