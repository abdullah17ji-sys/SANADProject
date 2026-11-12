"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Mail, ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { GoogleIcon, WhatsappIcon } from "@/components/auth/provider-icons";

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
export function LoginForm({ role = null, variant = "default" }) {
  const t = useTranslations("Auth");
  const router = useRouter();
  const searchParams = useSearchParams();
  const { locale } = useLocaleSwitcher();
  const isRtl = locale === "ar";
  const BackArrow = isRtl ? ArrowRight : ArrowLeft;

  const [step, setStep] = useState("contact"); // "contact" | "code"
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

  const isCard = variant === "card";
  const inputBase =
    "h-12 w-full rounded-xl border border-border bg-paper px-4 text-[15px] text-ink outline-none transition-colors placeholder:text-ink-soft/60 focus:border-primary/50 disabled:opacity-60";
  const primaryBtn =
    "mt-5 inline-flex h-12 w-full items-center justify-center gap-2 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50 " +
    (isCard
      ? "rounded-xl bg-primary text-primary-foreground"
      : "rounded-full bg-ink text-paper");
  const socialBtn =
    "inline-flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-border bg-paper-raised text-sm font-medium text-ink shadow-soft transition-colors hover:border-primary/40 disabled:opacity-60";

  const heading = role
    ? t("roles." + role + ".title")
    : isCard
      ? t("welcomeBack")
      : t("title");
  const subheading = isCard && !role ? t("welcomeBackSubtitle") : t("subtitle");

  return (
    <div className={"w-full max-w-sm " + (isCard ? "mx-auto text-center" : "")}>
      {role ? (
        <span className="mb-3 inline-flex items-center rounded-full border border-primary/30 bg-primary-soft px-3 py-1 text-xs font-medium text-primary">
          {t("roles." + role + ".badge")}
        </span>
      ) : null}

      {isCard && !role && step === "contact" ? (
        // The card layout leads with the logo in place of a text heading;
        // the h1 stays for assistive tech and document outline.
        <>
          <Image
            src="/logo.png"
            alt=""
            width={56}
            height={56}
            priority
            className="mx-auto h-14 w-14"
          />
          <h1 className="sr-only">{heading}</h1>
        </>
      ) : (
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          {step === "contact" ? heading : t("codeTitle")}
        </h1>
      )}
      <p
        className={
          (isCard && !role && step === "contact" ? "mt-4" : "mt-2") +
          " text-sm text-ink-soft"
        }
      >
        {step === "contact" ? subheading : t("codeSentTo", { contact })}
      </p>

      {errorText ? (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-start text-sm text-red-600 dark:text-red-400"
        >
          {errorText}
        </div>
      ) : null}

      {step === "contact" ? (
        <>
          <div className="mt-6">
            <button
              type="button"
              onClick={() => handleOAuth("google")}
              disabled={busy}
              className={socialBtn}
            >
              <GoogleIcon className="h-4 w-4" aria-hidden="true" />
              {t("continueWithGoogle")}
            </button>
          </div>

          <div className="my-6 flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="text-xs text-ink-soft">{t("dividerOr")}</span>
            <span className="h-px flex-1 bg-border" />
          </div>

          <div role="tablist" aria-label={heading} className="mb-4 flex gap-2">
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
                role="tab"
                aria-selected={channel === key}
                onClick={() => {
                  setChannel(key);
                  setContact("");
                  setError(null);
                }}
                className={
                  "inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-full border text-[13px] font-medium transition-colors " +
                  (channel === key
                    ? "border-primary/40 bg-primary-soft text-primary"
                    : "border-border text-ink-soft hover:text-ink")
                }
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSend} noValidate>
            <label
              htmlFor="contact"
              className="mb-1.5 block text-start text-[13px] font-medium text-ink"
            >
              {channel === "email" ? t("emailLabel") : t("phoneLabel")}
            </label>
            <input
              id="contact"
              name="contact"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              disabled={busy}
              required
              dir="ltr"
              type={channel === "email" ? "email" : "tel"}
              inputMode={channel === "email" ? "email" : "tel"}
              autoComplete={channel === "email" ? "email" : "tel"}
              placeholder={
                channel === "email"
                  ? t("emailPlaceholder")
                  : t("phonePlaceholder")
              }
              aria-describedby={
                channel === "whatsapp" ? "phone-hint" : undefined
              }
              className={inputBase + " text-start"}
            />
            {channel === "whatsapp" ? (
              <p
                id="phone-hint"
                className="mt-1.5 text-start text-xs text-ink-soft"
              >
                {t("phoneHint")}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy || !contact}
              className={primaryBtn}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {busy ? t("sending") : t("sendCode")}
            </button>
          </form>

          {!role && isCard ? (
            <p className="mt-6 text-center text-[13px] text-ink-soft">
              {t("noAccount")}{" "}
              <Link
                href="/register"
                className="font-medium text-primary transition-opacity hover:opacity-80"
              >
                {t("createAccount")}
              </Link>
            </p>
          ) : null}
          {channel === "email" ? (
            <Link
              href="/forgot-password"
              className="mt-4 block text-center text-sm font-medium text-primary"
            >
              {t("forgotPassword")}
            </Link>
          ) : null}
        </>
      ) : (
        <form onSubmit={handleVerify} className="mt-6" noValidate>
          <label
            htmlFor="otp"
            className="mb-1.5 block text-start text-[13px] font-medium text-ink"
          >
            {t("codeLabel")}
          </label>
          {/* dir="ltr" is required: under RTL the digits would render reversed. */}
          <input
            id="otp"
            name="otp"
            ref={codeInputRef}
            value={code}
            onChange={(e) =>
              setCode(
                e.target.value
                  .replace(NON_DIGITS, "")
                  .slice(0, MAX_CODE_LENGTH),
              )
            }
            disabled={busy}
            required
            dir="ltr"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={MAX_CODE_LENGTH}
            className={
              inputBase + " text-center font-mono text-xl tracking-[0.4em]"
            }
          />

          <button
            type="submit"
            disabled={busy || code.length < MIN_CODE_LENGTH}
            className={primaryBtn}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            {busy ? t("verifying") : t("verify")}
          </button>

          <div className="mt-4 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setStep("contact");
                setCode("");
                setError(null);
              }}
              disabled={busy}
              className="inline-flex items-center gap-1.5 text-[13px] text-ink-soft transition-colors hover:text-ink disabled:opacity-50"
            >
              <BackArrow className="h-3.5 w-3.5" aria-hidden="true" />
              {t("changeContact")}
            </button>
            <button
              type="button"
              onClick={handleSend}
              disabled={busy || cooldown > 0}
              className="text-[13px] font-medium text-primary transition-opacity hover:opacity-80 disabled:opacity-50"
            >
              {cooldown > 0
                ? t("resendIn", { seconds: cooldown })
                : t("resend")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
