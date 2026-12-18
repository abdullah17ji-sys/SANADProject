"use client";

import { ArrowDown, ArrowRight, Check, Quote } from "lucide-react";
import { cx } from "@/components/courses/ui";
import { SCENE_ICONS } from "@/components/studio/storyboard/icons";
import { SCENE_TYPE_ICONS } from "@/components/studio/storyboard/storyboard-ui";

/**
 * Static, schematic 16:9 preview of one scene (not the Remotion render): enough to see the
 * layout and the text that will be on screen. Colors come from the project brand.
 */

// Fixed locale: the same digits on the server render and in the browser.
const NUMBER = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

const DEFAULT_BRAND = {
  primaryColor: "#1f5c4a",
  accentColor: "#e8b04b",
  backgroundColor: "#f6f3ec",
  textColor: "#16201c",
};

function Placeholder({ width = "60%", color }) {
  return (
    <span
      className="block h-[5px] rounded-full opacity-25"
      style={{ width, backgroundColor: color }}
      aria-hidden="true"
    />
  );
}

function Heading({ children, color, className }) {
  if (!children) return <Placeholder width="55%" color={color} />;
  return (
    <p className={cx("line-clamp-2 font-display leading-tight font-semibold", className)}>{children}</p>
  );
}

function SceneIcon({ name, color, className = "h-5 w-5" }) {
  const Icon = SCENE_ICONS[name];
  if (!Icon) return null;
  return <Icon className={className} style={{ color }} aria-hidden="true" />;
}

function DiagramPreview({ diagram, brand }) {
  const nodes = (diagram?.nodes ?? []).slice(0, 8);
  if (nodes.length < 2) return <Placeholder width="70%" color={brand.textColor} />;
  const pill = (n) => (
    <span
      key={n.id}
      className="max-w-[5.5rem] truncate rounded-md border px-1.5 py-0.5 text-[8px] leading-tight font-semibold"
      style={{ borderColor: brand.primaryColor, color: brand.primaryColor, backgroundColor: "#ffffffcc" }}
    >
      {n.label || "…"}
    </span>
  );

  if (diagram.layout === "radial") {
    const [hub, ...rest] = nodes;
    const points = rest.map((n, i) => {
      const angle = (2 * Math.PI * i) / rest.length - Math.PI / 2;
      return { n, x: 50 + 36 * Math.cos(angle), y: 50 + 34 * Math.sin(angle) };
    });
    return (
      <div className="relative h-full w-full" dir="ltr">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {points.map((p) => (
            <line key={p.n.id} x1="50" y1="50" x2={p.x} y2={p.y} stroke={brand.accentColor} strokeWidth="0.8" />
          ))}
        </svg>
        <span className="absolute -translate-x-1/2 -translate-y-1/2" style={{ insetInlineStart: "50%", top: "50%" }}>
          {pill(hub)}
        </span>
        {points.map((p) => (
          <span
            key={p.n.id}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ insetInlineStart: `${p.x}%`, top: `${p.y}%` }}
          >
            {pill(p.n)}
          </span>
        ))}
      </div>
    );
  }

  const vertical = diagram.layout === "vertical";
  const Arrow = vertical ? ArrowDown : ArrowRight;
  return (
    <div
      className={cx(
        "flex h-full w-full items-center justify-center gap-1",
        vertical ? "flex-col" : "flex-wrap",
      )}
    >
      {nodes.map((n, i) => (
        <span key={n.id} className={cx("flex items-center gap-1", vertical && "flex-col")}>
          {pill(n)}
          {i < nodes.length - 1 ? (
            <Arrow className="h-2.5 w-2.5 shrink-0 rtl:-scale-x-100" style={{ color: brand.accentColor }} aria-hidden="true" />
          ) : null}
        </span>
      ))}
    </div>
  );
}

function CodePreview({ code }) {
  const lines = String(code?.source ?? "").split("\n").slice(0, 9);
  const highlight = new Set(code?.highlight ?? []);
  return (
    <div dir="ltr" className="h-full w-full overflow-hidden rounded-md bg-[#16201c] p-1.5 text-start font-mono text-[7px] leading-[1.45] text-[#e8efe9]">
      {lines.map((line, i) => (
        <div key={i} className={cx("truncate whitespace-pre px-1", highlight.has(i + 1) && "rounded-sm bg-[#e8b04b33]")}>
          <span className="me-1.5 opacity-40">{i + 1}</span>
          {line || " "}
        </div>
      ))}
    </div>
  );
}

function Body({ scene, brand }) {
  const muted = { color: brand.textColor, opacity: 0.7 };
  switch (scene.type) {
    case "title":
      return (
        <div className="flex h-full flex-col items-center justify-center gap-1.5 text-center">
          <span className="h-1 w-8 rounded-full" style={{ backgroundColor: brand.accentColor }} />
          <Heading color={brand.textColor} className="text-[13px]">{scene.heading}</Heading>
          {scene.body ? <p className="line-clamp-2 text-[8px]" style={muted}>{scene.body}</p> : null}
        </div>
      );
    case "concept":
      return (
        <div className="flex h-full items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: `${brand.primaryColor}1a` }}>
            <SceneIcon name={scene.icon || "Lightbulb"} color={brand.primaryColor} />
          </span>
          <div className="min-w-0 space-y-1">
            <Heading color={brand.textColor} className="text-[11px]">{scene.heading}</Heading>
            {scene.body ? <p className="line-clamp-3 text-[8px] leading-snug" style={muted}>{scene.body}</p> : <Placeholder color={brand.textColor} />}
          </div>
        </div>
      );
    case "bullets":
    case "summary": {
      const items = scene.bullets?.length ? scene.bullets : (scene.steps ?? []).map((s) => s.label);
      return (
        <div className="flex h-full flex-col justify-center gap-1.5">
          <Heading color={brand.textColor} className="text-[11px]">{scene.heading}</Heading>
          <ul className="space-y-1">
            {(items.length ? items : ["", ""]).slice(0, 6).map((b, i) => (
              <li key={i} className="flex items-center gap-1.5 text-[8px] leading-tight">
                {scene.type === "summary" ? (
                  <Check className="h-2.5 w-2.5 shrink-0" style={{ color: brand.primaryColor }} aria-hidden="true" />
                ) : (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: brand.accentColor }} />
                )}
                {b ? <span className="truncate">{b}</span> : <Placeholder color={brand.textColor} />}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case "diagram":
      return (
        <div className="flex h-full flex-col gap-1">
          {scene.heading ? <Heading color={brand.textColor} className="text-[10px]">{scene.heading}</Heading> : null}
          <div className="min-h-0 flex-1">
            <DiagramPreview diagram={scene.diagram} brand={brand} />
          </div>
        </div>
      );
    case "code":
      return (
        <div className="flex h-full flex-col gap-1">
          {scene.heading ? <Heading color={brand.textColor} className="text-[10px]">{scene.heading}</Heading> : null}
          <div className="min-h-0 flex-1">
            <CodePreview code={scene.code} />
          </div>
        </div>
      );
    case "stat":
      return (
        <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
          <p className="font-display text-[26px] leading-none font-bold" style={{ color: brand.primaryColor }} dir="ltr">
            {scene.stat ? `${scene.stat.prefix}${NUMBER.format(Number(scene.stat.value) || 0)}${scene.stat.suffix}` : "0"}
          </p>
          {scene.stat?.label ? <p className="line-clamp-2 text-[8px]" style={muted}>{scene.stat.label}</p> : <Placeholder color={brand.textColor} />}
        </div>
      );
    case "comparison":
      return (
        <div className="flex h-full flex-col gap-1">
          {scene.heading ? <Heading color={brand.textColor} className="text-[10px]">{scene.heading}</Heading> : null}
          <div className="grid min-h-0 flex-1 grid-cols-2 gap-1.5">
            {[scene.left, scene.right].map((col, i) => (
              <div key={i} className="min-w-0 rounded-md border p-1" style={{ borderColor: i ? brand.accentColor : brand.primaryColor }}>
                <p className="truncate text-[8px] font-bold" style={{ color: i ? brand.accentColor : brand.primaryColor }}>{col?.title || "-"}</p>
                {(col?.points ?? []).slice(0, 4).map((p, j) => (
                  <p key={j} className="truncate text-[7px]" style={muted}>{p}</p>
                ))}
              </div>
            ))}
          </div>
        </div>
      );
    case "timeline": {
      const steps = (scene.steps?.length ? scene.steps : [{ label: "" }, { label: "" }]).slice(0, 8);
      return (
        <div className="flex h-full flex-col justify-center gap-2">
          {scene.heading ? <Heading color={brand.textColor} className="text-[10px]">{scene.heading}</Heading> : null}
          <div className="relative">
            <span className="absolute inset-x-1 top-[4px] h-px" style={{ backgroundColor: brand.accentColor }} />
            <ol className="relative flex justify-between gap-0.5">
              {steps.map((s, i) => (
                <li key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: brand.primaryColor }} />
                  <span className="line-clamp-2 text-[7px] leading-tight">{s.label || "…"}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      );
    }
    case "quote":
      return (
        <div className="flex h-full flex-col justify-center gap-1">
          <Quote className="h-4 w-4" style={{ color: brand.accentColor }} aria-hidden="true" />
          {scene.quote?.text ? (
            <p className="line-clamp-3 font-display text-[10px] leading-snug italic">{scene.quote.text}</p>
          ) : (
            <Placeholder width="80%" color={brand.textColor} />
          )}
          {scene.quote?.author ? <p className="text-[7px] font-semibold" style={muted}>- {scene.quote.author}</p> : null}
        </div>
      );
    case "outro":
      return (
        <div className="flex h-full flex-col items-center justify-center gap-1.5 text-center">
          <Heading color={brand.textColor} className="text-[12px]">{scene.heading}</Heading>
          {scene.body ? <p className="line-clamp-2 text-[8px]" style={muted}>{scene.body}</p> : null}
          <span className="mt-0.5 h-3 w-14 rounded-full" style={{ backgroundColor: brand.primaryColor }} />
        </div>
      );
    default:
      return null;
  }
}

/**
 * @param {{ scene: object, brand?: object, language: "ar" | "en", index?: number, className?: string }} props
 */
export function SceneThumbnail({ scene, brand, language, index, className }) {
  const colors = { ...DEFAULT_BRAND, ...(brand ?? {}) };
  const TypeIcon = SCENE_TYPE_ICONS[scene.type];
  return (
    <div
      dir={language === "ar" ? "rtl" : "ltr"}
      lang={language}
      aria-hidden="true"
      className={cx(
        "relative aspect-video w-full overflow-hidden rounded-2xl border border-border/70 shadow-soft",
        className,
      )}
      style={{ backgroundColor: colors.backgroundColor, color: colors.textColor }}
    >
      <span className="absolute inset-y-0 start-0 w-1" style={{ backgroundColor: colors.primaryColor }} />
      <div className="absolute inset-0 px-4 py-3">
        <Body scene={scene} brand={colors} />
      </div>
      <span className="absolute top-1.5 end-1.5 flex items-center gap-1 rounded-full bg-black/55 px-1.5 py-0.5 text-[8px] font-semibold text-white">
        {TypeIcon ? <TypeIcon className="h-2.5 w-2.5" /> : null}
        {index != null ? index + 1 : null}
      </span>
      {scene.type !== "concept" && scene.icon && SCENE_ICONS[scene.icon] ? (
        <span className="absolute bottom-1.5 end-2 opacity-60">
          <SceneIcon name={scene.icon} color={colors.primaryColor} className="h-3.5 w-3.5" />
        </span>
      ) : null}
    </div>
  );
}
