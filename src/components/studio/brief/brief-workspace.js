"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  Check,
  Clock,
  FileText,
  Loader2,
  PenLine,
  RefreshCw,
  Save,
  Sparkles,
  Target,
  Users,
  Wand2,
} from "lucide-react";
import {
  generateBriefAction,
  saveBriefAction,
  saveIntakeAction,
} from "@/app/dashboard/studio/[projectId]/brief/actions";
import { BriefEditor } from "@/components/studio/brief/brief-editor";
import { IntakeFields, NotConfiguredNotice, ReasonAlert } from "@/components/studio/brief/intake-fields";
import { cx } from "@/components/courses/ui";
import { BriefSchema } from "@/lib/studio/schemas";
import { emptyBrief, fieldErrors, INSTRUCTION_MAX, normalizeBrief, parseBrief } from "@/lib/studio/brief/logic";

const SUGGESTIONS = ["practical", "shorter", "beginners", "project", "outcomes"];

const intakeValues = (project, intake) => ({
  idea: project.idea ?? "",
  language: project.language === "en" ? "en" : "ar",
  audience: project.audience ?? "",
  level: project.level ?? "beginner",
  targetHours: intake?.targetHours ? String(intake.targetHours) : "",
});

/** A stored brief that fails validation, made editable (defaults for whatever is missing). */
function draftFrom(rawBrief, project) {
  if (!rawBrief || typeof rawBrief !== "object") return null;
  const base = emptyBrief(project);
  const merged = { ...base, ...normalizeBrief({ ...base, ...rawBrief }) };
  return { ...merged, outcomes: merged.outcomes.length ? merged.outcomes : base.outcomes };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The Brief tab: the idea + inputs, AI generation / refinement, and the full brief editor.
 * @param {{ configured: boolean, project: object, intake: { targetHours: number | null },
 *   brief: object | null, rawBrief: object | null }} props
 */
export function BriefWorkspace({ configured, project, intake, brief, rawBrief }) {
  const t = useTranslations("Studio.brief");

  // Brief: `saved` is what the database has, `draft` what the editor shows.
  const [saved, setSaved] = useState(brief);
  const [draft, setDraft] = useState(() => brief ?? draftFrom(rawBrief, project));
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState(null);
  const [savedAt, setSavedAt] = useState(null);
  const [saving, startSave] = useTransition();

  // Intake (idea + inputs).
  const [intakeSaved, setIntakeSaved] = useState(() => intakeValues(project, intake));
  const [intakeDraft, setIntakeDraft] = useState(intakeSaved);
  const [intakeErrors, setIntakeErrors] = useState({});
  const [intakeError, setIntakeError] = useState(null);
  const [intakeSavedAt, setIntakeSavedAt] = useState(null);
  const [savingIntake, startIntake] = useTransition();

  // Generation.
  const [instruction, setInstruction] = useState("");
  const [genError, setGenError] = useState(null);
  const [generating, startGenerate] = useTransition();

  const dirty = draft !== null && !same(draft, saved);
  const intakeDirty = !same(intakeDraft, intakeSaved);
  const busy = generating || saving || savingIntake;

  // Do not lose edits on a reload / tab close.
  useEffect(() => {
    if (!dirty && !intakeDirty) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, intakeDirty]);

  async function persistIntake() {
    setIntakeError(null);
    const res = await saveIntakeAction(project.id, intakeDraft);
    if (res?.error) {
      setIntakeErrors(res.fields ?? {});
      setIntakeError(res.error === "invalid" && res.fields && Object.keys(res.fields).length ? null : res.error);
      return false;
    }
    setIntakeErrors({});
    setIntakeSaved(intakeDraft);
    setIntakeSavedAt(res.savedAt);
    return true;
  }

  const saveIntake = () => startIntake(async () => void (await persistIntake()));

  const generate = (note = "") => {
    if (dirty && !window.confirm(t("tab.confirmDiscard"))) return;
    startGenerate(async () => {
      setGenError(null);
      // Generation reads the saved inputs, so save pending input edits first.
      if (intakeDirty && !(await persistIntake())) return;
      const res = await generateBriefAction(project.id, { instruction: note });
      if (res?.error) {
        setGenError(res.error);
        return;
      }
      setSaved(res.brief);
      setDraft(res.brief);
      setErrors({});
      setSaveError(null);
      setInstruction("");
      setSavedAt(res.savedAt);
    });
  };

  const save = () => {
    const checked = parseBrief(draft);
    if (!checked.success) {
      setErrors(fieldErrors(checked.error));
      setSaveError("invalid");
      return;
    }
    startSave(async () => {
      setSaveError(null);
      const res = await saveBriefAction(project.id, checked.data);
      if (res?.error) {
        setErrors(res.fields ?? {});
        setSaveError(res.error);
        return;
      }
      setErrors({});
      setSaved(res.brief);
      setDraft(res.brief);
      setSavedAt(res.savedAt);
    });
  };

  const onDraftChange = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    if (Object.keys(errors).length) {
      // Clear the errors of the fields being edited.
      setErrors((e) =>
        Object.fromEntries(Object.entries(e).filter(([k]) => !Object.keys(patch).some((p) => k === p || k.startsWith(`${p}.`)))),
      );
    }
  };

  return (
    <div className="space-y-6">
      {!configured ? <NotConfiguredNotice /> : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {generating ? (
            <GeneratingCard regenerating={Boolean(saved)} />
          ) : draft === null ? (
            <GenerateHero
              configured={configured}
              disabled={busy || !intakeDraft.idea.trim()}
              onGenerate={() => generate()}
              onManual={() => setDraft(emptyBrief({ ...project, ...intakeDraft }))}
              error={genError}
            />
          ) : (
            <RefineCard
              configured={configured}
              hasBrief={Boolean(saved)}
              instruction={instruction}
              setInstruction={setInstruction}
              disabled={busy}
              onGenerate={generate}
              error={genError}
            />
          )}

          {draft !== null ? (
            <>
              {saved ? <BriefSummary brief={saved} /> : null}
              <BriefEditor brief={draft} onChange={onDraftChange} errors={errors} disabled={busy} />
              <SaveBar
                projectId={project.id}
                dirty={dirty}
                saving={saving}
                disabled={busy}
                hasSaved={Boolean(saved)}
                savedAt={savedAt}
                error={saveError}
                onSave={save}
                onReset={saved ? () => {
                  setDraft(saved);
                  setErrors({});
                  setSaveError(null);
                } : null}
              />
            </>
          ) : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          <section className="rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-lg tracking-tight text-ink">
              <PenLine className="h-4 w-4 text-primary" aria-hidden="true" />
              {t("tab.intakeTitle")}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">{t("tab.intakeHint")}</p>
            <div className="mt-5">
              <IntakeFields
                values={intakeDraft}
                onChange={(patch) => {
                  setIntakeDraft((v) => ({ ...v, ...patch }));
                  setIntakeSavedAt(null);
                }}
                errors={intakeErrors}
                disabled={busy}
                ideaRows={6}
                compact
              />
            </div>
            <ReasonAlert reason={intakeError} className="mt-4" />
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-ink-muted" aria-live="polite">
                {intakeSavedAt && !intakeDirty ? (
                  <span className="inline-flex items-center gap-1 text-success">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    {saved ? t("tab.intakeSavedRegenerate") : t("tab.intakeSaved")}
                  </span>
                ) : intakeDirty ? (
                  t("tab.unsaved")
                ) : null}
              </span>
              <button
                type="button"
                onClick={saveIntake}
                disabled={busy || !intakeDirty}
                className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-paper px-4 text-sm font-semibold text-ink transition-colors hover:bg-paper-sunken disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingIntake ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {t("tab.saveIntake")}
              </button>
            </div>
          </section>

          <section className="rounded-[2rem] border border-border bg-paper-sunken/60 p-5 sm:p-6">
            <h2 className="text-sm font-semibold text-ink">{t("tab.tipsTitle")}</h2>
            <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-ink-soft">
              {["one", "two", "three"].map((k) => (
                <li key={k} className="flex gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  {t(`tab.tips.${k}`)}
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

function GenerateHero({ configured, disabled, onGenerate, onManual, error }) {
  const t = useTranslations("Studio.brief");
  const parts = [
    { key: "audience", icon: Users },
    { key: "outcomes", icon: Target },
    { key: "hours", icon: Clock },
    { key: "titles", icon: FileText },
  ];
  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-border bg-paper-raised p-6 shadow-soft sm:p-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -end-20 -top-20 h-60 w-60 rounded-full bg-warm-100/70 blur-3xl"
      />
      <div className="relative">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-ink text-paper">
          <Wand2 className="h-6 w-6" aria-hidden="true" />
        </span>
        <h2 className="mt-5 font-display text-2xl tracking-tight text-ink sm:text-3xl">{t("tab.emptyTitle")}</h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-soft sm:text-base">{t("tab.emptyBody")}</p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {parts.map(({ key, icon: Icon }) => (
            <li key={key} className="flex items-start gap-3 rounded-2xl border border-border bg-paper p-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-sm leading-snug text-ink-soft">{t(`tab.includes.${key}`)}</span>
            </li>
          ))}
        </ul>
        <ReasonAlert reason={error} className="mt-5" />
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onGenerate}
            disabled={!configured || disabled}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-paper shadow-soft transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {t("tab.generate")}
          </button>
          <button
            type="button"
            onClick={onManual}
            className="inline-flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-ink-soft transition-colors hover:bg-paper-sunken hover:text-ink"
          >
            <PenLine className="h-4 w-4" aria-hidden="true" />
            {t("tab.writeManually")}
          </button>
        </div>
      </div>
    </section>
  );
}

function GeneratingCard({ regenerating }) {
  const t = useTranslations("Studio.brief");
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const phases = ["audience", "outcomes", "scope", "titles"];
  const phase = phases[Math.min(phases.length - 1, Math.floor(seconds / 8))];

  return (
    <section
      role="status"
      aria-live="polite"
      className="rounded-[2rem] border border-primary/30 bg-primary-soft/40 p-6 shadow-soft sm:p-8"
    >
      <div className="flex items-start gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-ink text-paper">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-xl tracking-tight text-ink">
            {regenerating ? t("tab.regenerating") : t("tab.generating")}
          </h2>
          <p className="mt-1 text-sm text-ink-soft">{t(`tab.phases.${phase}`)}</p>
          <p className="mt-3 text-xs text-ink-muted tabular-nums">{t("tab.elapsed", { seconds })}</p>
        </div>
      </div>
    </section>
  );
}

function RefineCard({ configured, hasBrief, instruction, setInstruction, disabled, onGenerate, error }) {
  const t = useTranslations("Studio.brief");
  const note = instruction.trim();

  return (
    <section className="rounded-[2rem] border border-border bg-paper-raised p-5 shadow-soft sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl tracking-tight text-ink">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
            {hasBrief ? t("tab.refineTitle") : t("tab.generateTitle")}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">
            {hasBrief ? t("tab.refineHint") : t("tab.generateHint")}
          </p>
        </div>
      </div>
      {hasBrief ? (
        <>
          <label htmlFor="brief-instruction" className="sr-only">
            {t("tab.instructionLabel")}
          </label>
          <textarea
            id="brief-instruction"
            dir="auto"
            rows={2}
            maxLength={INSTRUCTION_MAX}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            disabled={disabled || !configured}
            placeholder={t("tab.instructionPlaceholder")}
            className="mt-4 w-full resize-y rounded-xl border border-border bg-paper px-3.5 py-2.5 text-[15px] leading-relaxed text-ink outline-none placeholder:text-ink-faint focus:border-primary/60 disabled:opacity-60"
          />
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((key) => (
              <li key={key}>
                <button
                  type="button"
                  disabled={disabled || !configured}
                  onClick={() => setInstruction(t(`tab.suggestions.${key}`))}
                  className="rounded-full border border-border bg-paper px-2.5 py-1 text-xs text-ink-soft transition-colors hover:border-primary/40 hover:text-ink disabled:opacity-50"
                >
                  {t(`tab.suggestions.${key}`)}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <ReasonAlert reason={error} className="mt-4" />
      <div className="mt-4 flex flex-wrap gap-2">
        {hasBrief ? (
          <button
            type="button"
            onClick={() => onGenerate(note)}
            disabled={!configured || disabled || !note}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Wand2 className="h-4 w-4" aria-hidden="true" />
            {t("tab.regenerateWithInstruction")}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => onGenerate("")}
          disabled={!configured || disabled}
          className={cx(
            "inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50",
            hasBrief ? "border border-border bg-paper text-ink hover:bg-paper-sunken" : "bg-ink text-paper hover:opacity-90",
          )}
        >
          {hasBrief ? <RefreshCw className="h-4 w-4" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
          {hasBrief ? t("tab.regenerate") : t("tab.generate")}
        </button>
      </div>
    </section>
  );
}

/** At-a-glance read-out of the saved brief. */
function BriefSummary({ brief }) {
  const t = useTranslations("Studio.brief");
  const valid = useMemo(() => BriefSchema.safeParse(brief).success, [brief]);
  if (!valid) return null;
  const stats = [
    { icon: Target, value: brief.outcomes.length, label: t("summary.outcomes") },
    { icon: Clock, value: brief.estimatedHours, label: t("summary.hours") },
    { icon: Users, value: t(`levels.${brief.level}`), label: t("summary.level") },
  ];
  return (
    <ul className="grid grid-cols-3 gap-3">
      {stats.map(({ icon: Icon, value, label }) => (
        <li key={label} className="rounded-2xl border border-border bg-paper-raised p-4 shadow-soft">
          <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
          <p className="mt-2 font-display text-xl tracking-tight text-ink tabular-nums">{value}</p>
          <p className="text-xs text-ink-muted">{label}</p>
        </li>
      ))}
    </ul>
  );
}

function SaveBar({ projectId, dirty, saving, disabled, hasSaved, savedAt, error, onSave, onReset }) {
  const t = useTranslations("Studio.brief");
  return (
    <div className="sticky bottom-4 z-20 space-y-2">
      {error ? <ReasonAlert reason={error} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] border border-border bg-paper-raised/95 px-4 py-3 shadow-soft backdrop-blur sm:px-5">
        <span className="text-sm text-ink-soft" aria-live="polite">
          {dirty ? (
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
              {t("tab.unsaved")}
            </span>
          ) : savedAt ? (
            <span className="inline-flex items-center gap-1.5 text-success">
              <Check className="h-4 w-4" aria-hidden="true" />
              {t("tab.saved")}
            </span>
          ) : hasSaved ? (
            t("tab.upToDate")
          ) : (
            t("tab.notSavedYet")
          )}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {dirty && onReset ? (
            <button
              type="button"
              onClick={onReset}
              disabled={disabled}
              className="inline-flex h-10 items-center rounded-full px-4 text-sm font-medium text-ink-soft hover:bg-paper-sunken hover:text-ink disabled:opacity-50"
            >
              {t("tab.discard")}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onSave}
            disabled={disabled || (!dirty && hasSaved)}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            {t("tab.save")}
          </button>
          {hasSaved ? (
            <Link
              href={`/dashboard/studio/${projectId}/syllabus`}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-paper px-4 text-sm font-semibold text-ink transition-colors hover:bg-paper-sunken"
            >
              {t("tab.next")}
              <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
