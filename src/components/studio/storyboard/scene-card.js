"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Clock, Copy, Plus, Trash2, X } from "lucide-react";
import { SCENE_TYPES } from "@/lib/studio/schemas";
import {
  DIAGRAM_LAYOUTS,
  MOTION_EMPHASIS,
  MOTION_ENTER,
  MOTION_TRANSITION,
  SCENE_FIELDS,
  SUGGESTED_ICONS,
  countWords,
  estimateSeconds,
  formatLineList,
  parseLineList,
  withTypeDefaults,
} from "@/lib/studio/storyboard/model";
import { btnIcon, cx, input, label } from "@/components/courses/ui";
import { SceneThumbnail } from "@/components/studio/storyboard/scene-thumbnail";
import { SCENE_TYPE_ICONS, useDurationFormat } from "@/components/studio/storyboard/storyboard-ui";

const small = cx(input, "h-9 text-sm");
const area = cx(input, "py-2 text-sm leading-relaxed");
const select = cx(input, "h-9 text-sm");

// --- Field primitives -----------------------------------------------------------------------

function TextField({ id, labelText, value, onChange, maxLength, contentDir, placeholder, className }) {
  return (
    <div className={className}>
      <label htmlFor={id} className={label}>
        {labelText}
      </label>
      <input
        id={id}
        value={value ?? ""}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={small}
        {...contentDir}
      />
    </div>
  );
}

function AreaField({ id, labelText, value, onChange, maxLength, rows = 2, contentDir, className, mono }) {
  return (
    <div className={className}>
      <label htmlFor={id} className={label}>
        {labelText}
      </label>
      <textarea
        id={id}
        value={value ?? ""}
        rows={rows}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        className={cx(area, mono && "font-mono text-sm")}
        {...contentDir}
      />
    </div>
  );
}

/** Editable list of short strings (bullets, comparison points). */
function StringList({ id, labelText, items, onChange, max, maxLength, contentDir, addLabel, removeLabel }) {
  const list = items ?? [];
  return (
    <fieldset>
      <legend className={label}>{labelText}</legend>
      <ol className="space-y-2">
        {list.map((item, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="w-5 shrink-0 text-center text-xs font-semibold text-ink-faint">{i + 1}</span>
            <input
              id={`${id}-${i}`}
              aria-label={`${labelText} ${i + 1}`}
              value={item}
              maxLength={maxLength}
              onChange={(e) => onChange(list.map((x, j) => (j === i ? e.target.value : x)))}
              className={small}
              {...contentDir}
            />
            <button
              type="button"
              onClick={() => onChange(list.filter((_, j) => j !== i))}
              className={btnIcon}
              aria-label={`${removeLabel} ${i + 1}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      {list.length < max ? (
        <button
          type="button"
          onClick={() => onChange([...list, ""])}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-soft"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {addLabel}
        </button>
      ) : null}
    </fieldset>
  );
}

function SelectField({ id, labelText, value, options, onChange, render }) {
  return (
    <div>
      <label htmlFor={id} className={label}>
        {labelText}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={select}>
        {options.map((o) => (
          <option key={o} value={o}>
            {render(o)}
          </option>
        ))}
      </select>
    </div>
  );
}

// --- Type-specific editors ------------------------------------------------------------------

function StepsEditor({ uid, scene, set, t, contentDir }) {
  const steps = scene.steps ?? [];
  const update = (i, patch) => set({ steps: steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  return (
    <fieldset>
      <legend className={label}>{t("fields.steps")}</legend>
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={i} className="grid grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1.6fr)_auto] items-center gap-2">
            <span className="text-center text-xs font-semibold text-ink-faint">{i + 1}</span>
            <input
              id={`${uid}-step-${i}`}
              aria-label={t("fields.stepLabel", { n: i + 1 })}
              placeholder={t("fields.stepLabelPlaceholder")}
              value={s.label}
              maxLength={80}
              onChange={(e) => update(i, { label: e.target.value })}
              className={small}
              {...contentDir}
            />
            <input
              aria-label={t("fields.stepDetail", { n: i + 1 })}
              placeholder={t("fields.stepDetailPlaceholder")}
              value={s.detail ?? ""}
              maxLength={200}
              onChange={(e) => update(i, { detail: e.target.value })}
              className={small}
              {...contentDir}
            />
            <button
              type="button"
              onClick={() => set({ steps: steps.filter((_, j) => j !== i) })}
              className={btnIcon}
              aria-label={t("actions.removeItem", { n: i + 1 })}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      {steps.length < 8 ? (
        <button
          type="button"
          onClick={() => set({ steps: [...steps, { label: "", detail: "" }] })}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-soft"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {t("actions.addStep")}
        </button>
      ) : null}
    </fieldset>
  );
}

function DiagramEditor({ uid, scene, set, t, contentDir }) {
  const diagram = scene.diagram ?? { nodes: [], edges: [], layout: "horizontal" };
  const put = (patch) => set({ diagram: { ...diagram, ...patch } });
  const nodes = diagram.nodes ?? [];
  const edges = diagram.edges ?? [];
  const nodeLabel = (id) => nodes.find((n) => n.id === id)?.label || id;

  const addNode = () => {
    const taken = new Set(nodes.map((n) => n.id));
    let k = nodes.length + 1;
    while (taken.has(`n${k}`)) k++;
    put({ nodes: [...nodes, { id: `n${k}`, label: "" }] });
  };
  const removeNode = (id) =>
    put({
      nodes: nodes.filter((n) => n.id !== id),
      edges: edges.filter((e) => e.from !== id && e.to !== id),
    });
  const updateEdge = (i, patch) => put({ edges: edges.map((e, j) => (j === i ? { ...e, ...patch } : e)) });

  return (
    <div className="space-y-4">
      <SelectField
        id={`${uid}-layout`}
        labelText={t("fields.layout")}
        value={diagram.layout ?? "horizontal"}
        options={DIAGRAM_LAYOUTS}
        onChange={(v) => put({ layout: v })}
        render={(o) => t(`layouts.${o}`)}
      />
      <fieldset>
        <legend className={label}>{t("fields.nodes")}</legend>
        <ul className="grid gap-2 sm:grid-cols-2">
          {nodes.map((n, i) => (
            <li key={n.id} className="flex items-center gap-2">
              <input
                aria-label={t("fields.nodeLabel", { n: i + 1 })}
                value={n.label}
                maxLength={80}
                onChange={(e) => put({ nodes: nodes.map((x) => (x.id === n.id ? { ...x, label: e.target.value } : x)) })}
                className={small}
                {...contentDir}
              />
              <button type="button" onClick={() => removeNode(n.id)} className={btnIcon} aria-label={t("actions.removeItem", { n: i + 1 })}>
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {nodes.length < 8 ? (
          <button type="button" onClick={addNode} className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-soft">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t("actions.addNode")}
          </button>
        ) : null}
      </fieldset>
      <fieldset>
        <legend className={label}>{t("fields.edges")}</legend>
        <ul className="space-y-2">
          {edges.map((e, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
              {["from", "to"].map((end) => (
                <select
                  key={end}
                  aria-label={t(`fields.edge_${end}`, { n: i + 1 })}
                  value={e[end]}
                  onChange={(ev) => updateEdge(i, { [end]: ev.target.value })}
                  className={select}
                  {...contentDir}
                >
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {nodeLabel(n.id)}
                    </option>
                  ))}
                </select>
              ))}
              <input
                aria-label={t("fields.edgeLabel", { n: i + 1 })}
                placeholder={t("fields.edgeLabelPlaceholder")}
                value={e.label ?? ""}
                maxLength={60}
                onChange={(ev) => updateEdge(i, { label: ev.target.value })}
                className={small}
                {...contentDir}
              />
              <button type="button" onClick={() => put({ edges: edges.filter((_, j) => j !== i) })} className={btnIcon} aria-label={t("actions.removeItem", { n: i + 1 })}>
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {edges.length < 12 && nodes.length >= 2 ? (
          <button
            type="button"
            onClick={() => put({ edges: [...edges, { from: nodes[0].id, to: nodes[1].id, label: "" }] })}
            className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-soft"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t("actions.addEdge")}
          </button>
        ) : null}
      </fieldset>
    </div>
  );
}

function CodeEditor({ uid, scene, set, t }) {
  const code = scene.code ?? { language: "text", source: "", highlight: [] };
  const put = (patch) => set({ code: { ...code, ...patch } });
  return (
    <div className="space-y-4" dir="ltr">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField id={`${uid}-lang`} labelText={t("fields.codeLanguage")} value={code.language} maxLength={30} onChange={(v) => put({ language: v })} placeholder="python" />
        <div>
          <label htmlFor={`${uid}-hl`} className={label}>
            {t("fields.highlight")}
          </label>
          <input
            id={`${uid}-hl`}
            key={formatLineList(code.highlight)}
            defaultValue={formatLineList(code.highlight)}
            placeholder="2, 4-6"
            onBlur={(e) => put({ highlight: parseLineList(e.target.value) })}
            className={small}
          />
        </div>
      </div>
      <AreaField id={`${uid}-src`} labelText={t("fields.codeSource")} value={code.source} rows={7} maxLength={3000} mono onChange={(v) => put({ source: v })} />
    </div>
  );
}

function StatEditor({ uid, scene, set, t, contentDir }) {
  const stat = scene.stat ?? { value: 0, prefix: "", suffix: "", label: "" };
  const put = (patch) => set({ stat: { ...stat, ...patch } });
  return (
    <div className="grid gap-4 sm:grid-cols-[6rem_minmax(0,1fr)_6rem]">
      <TextField id={`${uid}-prefix`} labelText={t("fields.prefix")} value={stat.prefix} maxLength={10} onChange={(v) => put({ prefix: v })} placeholder="$" />
      <div>
        <label htmlFor={`${uid}-value`} className={label}>
          {t("fields.value")}
        </label>
        <input
          id={`${uid}-value`}
          type="number"
          inputMode="decimal"
          dir="ltr"
          value={Number.isFinite(stat.value) ? stat.value : ""}
          onChange={(e) => put({ value: e.target.value === "" ? 0 : Number(e.target.value) })}
          className={small}
        />
      </div>
      <TextField id={`${uid}-suffix`} labelText={t("fields.suffix")} value={stat.suffix} maxLength={10} onChange={(v) => put({ suffix: v })} placeholder="%" />
      <TextField className="sm:col-span-3" id={`${uid}-statlabel`} labelText={t("fields.statLabel")} value={stat.label} maxLength={120} onChange={(v) => put({ label: v })} contentDir={contentDir} />
    </div>
  );
}

function ComparisonEditor({ uid, scene, set, t, contentDir }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {["left", "right"].map((side) => {
        const col = scene[side] ?? { title: "", points: [] };
        const put = (patch) => set({ [side]: { ...col, ...patch } });
        return (
          <div key={side} className="space-y-3 rounded-2xl border border-border/70 bg-paper p-4">
            <TextField id={`${uid}-${side}-title`} labelText={t(`fields.${side}Title`)} value={col.title} maxLength={80} onChange={(v) => put({ title: v })} contentDir={contentDir} />
            <StringList
              id={`${uid}-${side}-points`}
              labelText={t("fields.points")}
              items={col.points}
              max={5}
              maxLength={140}
              onChange={(points) => put({ points })}
              contentDir={contentDir}
              addLabel={t("actions.addPoint")}
              removeLabel={t("actions.remove")}
            />
          </div>
        );
      })}
    </div>
  );
}

function IconField({ id, value, onChange, t }) {
  const options = value && !SUGGESTED_ICONS.includes(value) ? [value, ...SUGGESTED_ICONS] : SUGGESTED_ICONS;
  return (
    <div>
      <label htmlFor={id} className={label}>
        {t("fields.icon")}
      </label>
      <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={select} dir="ltr">
        <option value="">{t("fields.noIcon")}</option>
        {options.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

// --- The card -------------------------------------------------------------------------------

/**
 * One scene of the storyboard editor: thumbnail, type, narration (with live timing), the
 * fields its type uses, motion, and reorder / duplicate / delete.
 */
export function SceneCard({
  scene,
  index,
  total,
  language,
  brand,
  problems = [],
  disabled,
  onChange,
  onMove,
  onDuplicate,
  onDelete,
  canDelete,
}) {
  const t = useTranslations("Studio.storyboard");
  const formatDuration = useDurationFormat();
  const uid = useId();
  const contentDir = { dir: language === "ar" ? "rtl" : "ltr", lang: language };
  const fields = SCENE_FIELDS[scene.type] ?? [];
  const words = countWords(scene.narration);
  const set = (patch) => onChange({ ...scene, ...patch });
  const setMotion = (patch) => onChange({ ...scene, motion: { ...scene.motion, ...patch } });
  const TypeIcon = SCENE_TYPE_ICONS[scene.type];

  return (
    <article
      aria-labelledby={`${uid}-title`}
      className={cx(
        "shadow-soft rounded-3xl border bg-paper-raised",
        problems.length ? "border-danger/50" : "border-border",
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-5 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">
            {index + 1}
          </span>
          <h3 id={`${uid}-title`} className="flex min-w-0 items-center gap-2 font-display text-lg leading-tight text-ink">
            {TypeIcon ? <TypeIcon className="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" /> : null}
            <span className="truncate">{t(`types.${scene.type}`)}</span>
          </h3>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-paper-sunken px-2.5 py-0.5 text-sm font-semibold text-ink-soft">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {formatDuration(scene.durationHintSec)}
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          <button type="button" className={btnIcon} disabled={disabled || index === 0} onClick={() => onMove(-1)} aria-label={t("actions.moveUp", { n: index + 1 })} title={t("actions.moveUp", { n: index + 1 })}>
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" className={btnIcon} disabled={disabled || index === total - 1} onClick={() => onMove(1)} aria-label={t("actions.moveDown", { n: index + 1 })} title={t("actions.moveDown", { n: index + 1 })}>
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" className={btnIcon} disabled={disabled} onClick={onDuplicate} aria-label={t("actions.duplicate", { n: index + 1 })} title={t("actions.duplicate", { n: index + 1 })}>
            <Copy className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={cx(btnIcon, "hover:bg-danger/10 hover:text-danger")}
            disabled={disabled || !canDelete}
            onClick={onDelete}
            aria-label={t("actions.delete", { n: index + 1 })}
            title={t("actions.delete", { n: index + 1 })}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      <fieldset disabled={disabled} className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="space-y-4">
          <SceneThumbnail scene={scene} brand={brand} language={language} index={index} />
          <SelectField
            id={`${uid}-type`}
            labelText={t("fields.type")}
            value={scene.type}
            options={SCENE_TYPES}
            onChange={(type) => onChange(withTypeDefaults(scene, type))}
            render={(o) => t(`types.${o}`)}
          />
          <p className="-mt-2 text-xs leading-relaxed text-ink-muted">{t(`typeHints.${scene.type}`)}</p>
          <IconField id={`${uid}-icon`} value={scene.icon} onChange={(icon) => set({ icon })} t={t} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
            <SelectField id={`${uid}-enter`} labelText={t("motion.enter")} value={scene.motion?.enter ?? "fade"} options={MOTION_ENTER} onChange={(v) => setMotion({ enter: v })} render={(o) => t(`motion.enterOptions.${o}`)} />
            <SelectField id={`${uid}-emphasis`} labelText={t("motion.emphasis")} value={scene.motion?.emphasis ?? "none"} options={MOTION_EMPHASIS} onChange={(v) => setMotion({ emphasis: v })} render={(o) => t(`motion.emphasisOptions.${o}`)} />
            <SelectField id={`${uid}-transition`} labelText={t("motion.transition")} value={scene.motion?.transition ?? "fade"} options={MOTION_TRANSITION} onChange={(v) => setMotion({ transition: v })} render={(o) => t(`motion.transitionOptions.${o}`)} />
          </div>
        </div>

        <div className="min-w-0 space-y-5">
          <div>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
              <label htmlFor={`${uid}-narration`} className="text-sm font-medium text-ink">
                {t("fields.narration")}
              </label>
              <span className="text-xs text-ink-muted tabular-nums" aria-live="polite">
                {t("wordCount", { count: words })} - {t("estimate", { duration: formatDuration(estimateSeconds(scene.narration, language)) })}
              </span>
            </div>
            <textarea
              id={`${uid}-narration`}
              value={scene.narration}
              rows={5}
              maxLength={2500}
              onChange={(e) =>
                set({
                  narration: e.target.value,
                  durationHintSec: estimateSeconds(e.target.value, language),
                })
              }
              placeholder={t("fields.narrationPlaceholder")}
              aria-invalid={problems.some((p) => p.code === "narration_required") || undefined}
              className={cx(area, "text-base")}
              {...contentDir}
            />
            {words > 120 ? <p className="mt-1.5 text-xs text-warm-800">{t("narrationLong")}</p> : null}
          </div>

          {fields.includes("heading") ? (
            <TextField id={`${uid}-heading`} labelText={t("fields.heading")} value={scene.heading} maxLength={160} onChange={(heading) => set({ heading })} contentDir={contentDir} />
          ) : null}
          {fields.includes("body") ? (
            <AreaField id={`${uid}-body`} labelText={t(scene.type === "title" ? "fields.subtitle" : scene.type === "outro" ? "fields.callToAction" : "fields.body")} value={scene.body} maxLength={600} onChange={(body) => set({ body })} contentDir={contentDir} />
          ) : null}
          {fields.includes("bullets") ? (
            <StringList
              id={`${uid}-bullets`}
              labelText={t("fields.bullets")}
              items={scene.bullets}
              max={6}
              maxLength={160}
              onChange={(bullets) => set({ bullets })}
              contentDir={contentDir}
              addLabel={t("actions.addBullet")}
              removeLabel={t("actions.remove")}
            />
          ) : null}
          {fields.includes("steps") ? <StepsEditor uid={uid} scene={scene} set={set} t={t} contentDir={contentDir} /> : null}
          {fields.includes("diagram") ? <DiagramEditor uid={uid} scene={scene} set={set} t={t} contentDir={contentDir} /> : null}
          {fields.includes("code") ? <CodeEditor uid={uid} scene={scene} set={set} t={t} /> : null}
          {fields.includes("stat") ? <StatEditor uid={uid} scene={scene} set={set} t={t} contentDir={contentDir} /> : null}
          {fields.includes("quote") ? (
            <div className="grid gap-4">
              <AreaField id={`${uid}-quote`} labelText={t("fields.quote")} value={scene.quote?.text} maxLength={400} onChange={(text) => set({ quote: { author: "", ...scene.quote, text } })} contentDir={contentDir} />
              <TextField id={`${uid}-author`} labelText={t("fields.author")} value={scene.quote?.author} maxLength={120} onChange={(author) => set({ quote: { text: "", ...scene.quote, author } })} contentDir={contentDir} />
            </div>
          ) : null}
          {fields.includes("comparison") ? <ComparisonEditor uid={uid} scene={scene} set={set} t={t} contentDir={contentDir} /> : null}

          {problems.length ? (
            <ul role="alert" className="space-y-1 rounded-2xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
              {[...new Set(problems.map((p) => p.code))].map((code) => (
                <li key={code}>{t(`issues.${code}`)}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </fieldset>
    </article>
  );
}
