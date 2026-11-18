/**
 * Silent motion-graphics showcase: an instructor goes from one idea to a published course in
 * AI Studio. No audio. 1920x1080 @ 30fps. Rendered with Remotion (composition "StudioShowcase").
 */
import React from "react";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { TransitionSeries, linearTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { ensureFonts, FONT_NAMES } from "../fonts.js";
import { SHOWCASE_COPY } from "./copy.js";

// --- Palette & timing -----------------------------------------------------------------------

const C = {
  paper: "#f6f3ec",
  raised: "#fffdf8",
  sunken: "#ece7dc",
  border: "#ddd6c7",
  ink: "#16201c",
  soft: "#4b5a53",
  muted: "#7d877f",
  primary: "#1f5c4a",
  primarySoft: "#dcebe4",
  accent: "#e8b04b",
  accentSoft: "#fbefd5",
  success: "#2f8a5b",
  danger: "#c8553d",
};

const T = 16; // transition frames
const SCENES = [
  { id: "intro", frames: 120 },
  { id: "idea", frames: 190 },
  { id: "brief", frames: 165 },
  { id: "syllabus", frames: 180 },
  { id: "lessons", frames: 190 },
  { id: "quizzes", frames: 160 },
  { id: "storyboard", frames: 165 },
  { id: "voice", frames: 160 },
  { id: "video", frames: 165 },
  { id: "publish", frames: 175 },
  { id: "outro", frames: 130 },
];

/** Frame at which each scene starts on the global timeline (transitions overlap scenes). */
const STARTS = SCENES.reduce((acc, s, i) => {
  acc.push(i === 0 ? 0 : acc[i - 1] + SCENES[i - 1].frames - T);
  return acc;
}, []);

export const SHOWCASE_DURATION = STARTS.at(-1) + SCENES.at(-1).frames;
export const SHOWCASE_FPS = 30;

// --- Small helpers --------------------------------------------------------------------------

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };

function useIn(delay = 0, config = { damping: 200 }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config });
}

function rise(p, distance = 40) {
  return { opacity: p, transform: `translateY(${(1 - p) * distance}px)` };
}

function pop(p) {
  return { opacity: Math.min(1, p * 1.4), transform: `scale(${0.85 + 0.15 * p})` };
}

function Card({ style, children }) {
  return (
    <div
      style={{
        background: C.raised,
        border: `2px solid ${C.border}`,
        borderRadius: 36,
        boxShadow: "0 30px 80px -30px rgba(22,32,28,0.28), 0 6px 18px -8px rgba(22,32,28,0.12)",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function Eyebrow({ children, color = C.primary }) {
  return (
    <div style={{ fontSize: 26, fontWeight: 700, letterSpacing: 1, color, textTransform: "uppercase" }}>
      {children}
    </div>
  );
}

function Chip({ children, tone = "neutral", style }) {
  const tones = {
    neutral: { background: C.sunken, color: C.soft },
    primary: { background: C.primarySoft, color: C.primary },
    accent: { background: C.accentSoft, color: "#8a5a07" },
  };
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 10,
        borderRadius: 999,
        padding: "10px 24px",
        fontSize: 26,
        fontWeight: 700,
        ...tones[tone],
        ...style,
      }}
    >
      {children}
    </span>
  );
}

function Check({ size = 34, color = C.success, progress = 1 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="11" fill={color} opacity={progress} />
      <path
        d="M7 12.5l3.2 3.2L17 9"
        fill="none"
        stroke="#fff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="16"
        strokeDashoffset={16 * (1 - progress)}
      />
    </svg>
  );
}

function Sparkle({ size = 40, color = C.accent, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={style}>
      <path d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z" fill={color} />
    </svg>
  );
}

/** Mouse pointer that glides between points and "clicks" (ripple) at given frames. */
function Cursor({ path, clicks = [] }) {
  const frame = useCurrentFrame();
  let x = path[0].x;
  let y = path[0].y;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (frame >= a.f) {
      const t = interpolate(frame, [a.f, b.f], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
      x = a.x + (b.x - a.x) * t;
      y = a.y + (b.y - a.y) * t;
    }
  }
  const opacity = interpolate(frame, [path[0].f - 10, path[0].f], [0, 1], clamp);
  const press = clicks.reduce((s, c) => Math.max(s, interpolate(frame, [c, c + 4, c + 10], [0, 1, 0], clamp)), 0);
  return (
    <div style={{ position: "absolute", left: x, top: y, opacity, pointerEvents: "none", zIndex: 50 }}>
      {clicks.map((c) => {
        const r = interpolate(frame, [c, c + 18], [0, 1], clamp);
        return frame >= c && r < 1 ? (
          <div
            key={c}
            style={{
              position: "absolute",
              left: -40 * r,
              top: -40 * r,
              width: 80 * r,
              height: 80 * r,
              borderRadius: "50%",
              border: `4px solid ${C.accent}`,
              opacity: 1 - r,
            }}
          />
        ) : null;
      })}
      <svg width="46" height="46" viewBox="0 0 24 24" style={{ transform: `scale(${1 - press * 0.15})`, transformOrigin: "0 0" }}>
        <path
          d="M4 2l15 9.5-6.6 1.4 3.9 7.3-3 1.6-3.9-7.3L4 19z"
          fill={C.ink}
          stroke="#fff"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

// --- Background & chrome --------------------------------------------------------------------

function Backdrop() {
  const frame = useCurrentFrame();
  const drift = (speed, amp) => Math.sin(frame / speed) * amp;
  return (
    <AbsoluteFill style={{ background: C.paper, overflow: "hidden" }}>
      <svg width="1920" height="1080" style={{ position: "absolute", inset: 0, opacity: 0.5 }}>
        <defs>
          <pattern id="dots" width="48" height="48" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="2" fill={C.border} />
          </pattern>
        </defs>
        <rect width="1920" height="1080" fill="url(#dots)" />
      </svg>
      <div
        style={{
          position: "absolute",
          width: 900,
          height: 900,
          borderRadius: "50%",
          left: -250 + drift(90, 60),
          top: -350 + drift(120, 40),
          background: `radial-gradient(circle, ${C.primarySoft} 0%, rgba(220,235,228,0) 70%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 800,
          height: 800,
          borderRadius: "50%",
          right: -260 + drift(110, 50),
          bottom: -380 + drift(80, 40),
          background: `radial-gradient(circle, ${C.accentSoft} 0%, rgba(251,239,213,0) 70%)`,
        }}
      />
    </AbsoluteFill>
  );
}

/** Pipeline stepper across the top; the active step follows the scene on screen. */
function Stepper({ copy }) {
  const frame = useCurrentFrame();
  const first = STARTS[1];
  const last = STARTS[SCENES.length - 1];
  const opacity = interpolate(frame, [first, first + 15, last, last + 12], [0, 1, 1, 0], clamp);
  if (opacity <= 0) return null;
  // Continuous position of the active step (0..8), eased between scenes.
  let pos = 0;
  for (let i = 1; i < SCENES.length - 1; i++) {
    pos += interpolate(frame, [STARTS[i + 1] - 4, STARTS[i + 1] + 12], [0, 1], {
      ...clamp,
      easing: Easing.inOut(Easing.cubic),
    });
  }
  pos = Math.min(pos, copy.steps.length - 1);
  return (
    <div
      style={{
        position: "absolute",
        top: 44,
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
        opacity,
        transform: `translateY(${(1 - opacity) * -30}px)`,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: 10,
          background: "rgba(255,253,248,0.85)",
          border: `2px solid ${C.border}`,
          borderRadius: 999,
          boxShadow: "0 12px 30px -18px rgba(22,32,28,0.4)",
        }}
      >
        {copy.steps.map((label, i) => {
          const active = Math.max(0, 1 - Math.abs(pos - i));
          const done = pos > i + 0.5;
          return (
            <div
              key={label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "10px 20px",
                borderRadius: 999,
                fontSize: 22,
                fontWeight: 700,
                background: active > 0.05 ? `rgba(31,92,74,${active})` : "transparent",
                color: active > 0.5 ? "#fff" : done ? C.primary : C.muted,
              }}
            >
              {done ? (
                <Check size={22} color={C.primary} />
              ) : (
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: "50%",
                    background: active > 0.5 ? C.accent : C.border,
                  }}
                />
              )}
              {label}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Content area below the stepper. */
function Frame({ children, style }) {
  return (
    <AbsoluteFill style={{ padding: "170px 140px 80px", ...style }}>
      {children}
    </AbsoluteFill>
  );
}

// --- Scenes ---------------------------------------------------------------------------------

function Logo({ size = 120 }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        background: C.primary,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow: `0 20px 50px -20px ${C.primary}`,
      }}
    >
      <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none">
        <path d="M15 4l5 5-11 11H4v-5z" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
        <path d="M13 6l5 5" stroke={C.accent} strokeWidth="2" />
        <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" fill={C.accent} />
      </svg>
    </div>
  );
}

function IntroScene({ copy }) {
  const logo = useIn(4, { damping: 12, stiffness: 120 });
  const title = useIn(16);
  const tag = useIn(30);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 36 }}>
      <div style={pop(logo)}>
        <Logo size={150} />
      </div>
      <div style={{ ...rise(title), textAlign: "center" }}>
        <div style={{ fontSize: 40, fontWeight: 700, color: C.primary }}>{copy.brand}</div>
        <div style={{ fontSize: 110, fontWeight: 800, color: C.ink, lineHeight: 1.1 }}>{copy.product}</div>
      </div>
      <div style={{ ...rise(tag), fontSize: 46, color: C.soft, fontWeight: 500 }}>{copy.tagline}</div>
    </AbsoluteFill>
  );
}

function IdeaScene({ copy }) {
  const frame = useCurrentFrame();
  const card = useIn(0);
  const text = copy.idea.text;
  const typed = Math.round(interpolate(frame, [18, 105], [0, text.length], clamp));
  const caret = Math.floor(frame / 8) % 2 === 0 && typed < text.length;
  const meta = useIn(105);
  const clickAt = 150;
  const pressed = interpolate(frame, [clickAt, clickAt + 5, clickAt + 12], [1, 0.94, 1], clamp);
  const loading = frame > clickAt + 6;
  const spin = (frame - clickAt) * 12;
  return (
    <Frame style={{ alignItems: "center", justifyContent: "center" }}>
      <Card style={{ width: 1350, padding: "60px 70px", ...rise(card) }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <Sparkle size={44} />
          <div style={{ fontSize: 44, fontWeight: 800, color: C.ink }}>{copy.idea.label}</div>
        </div>
        <div
          style={{
            marginTop: 36,
            minHeight: 190,
            padding: "30px 36px",
            borderRadius: 26,
            border: `3px solid ${typed < text.length ? C.primary : C.border}`,
            background: C.paper,
            fontSize: 44,
            lineHeight: 1.5,
            color: C.ink,
            fontWeight: 500,
          }}
        >
          <span dir="auto">{text.slice(0, typed)}</span>
          <span style={{ opacity: caret ? 1 : 0, color: C.primary }}>|</span>
        </div>
        <div style={{ marginTop: 34, display: "flex", alignItems: "center", gap: 18, ...rise(meta, 20) }}>
          <Chip>
            {copy.idea.audienceLabel}: <span style={{ color: C.ink }}>{copy.idea.audience}</span>
          </Chip>
          <Chip>
            {copy.idea.levelLabel}: <span style={{ color: C.ink }}>{copy.idea.level}</span>
          </Chip>
          <div style={{ flex: 1 }} />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 16,
              padding: "22px 40px",
              borderRadius: 999,
              background: C.ink,
              color: C.paper,
              fontSize: 32,
              fontWeight: 800,
              transform: `scale(${pressed})`,
            }}
          >
            {loading ? (
              <svg width="34" height="34" viewBox="0 0 24 24" style={{ transform: `rotate(${spin}deg)` }}>
                <circle cx="12" cy="12" r="9" stroke="rgba(246,243,236,0.3)" strokeWidth="3" fill="none" />
                <path d="M12 3a9 9 0 0 1 9 9" stroke={C.accent} strokeWidth="3" fill="none" strokeLinecap="round" />
              </svg>
            ) : (
              <Sparkle size={34} />
            )}
            {copy.idea.button}
          </div>
        </div>
      </Card>
      <Cursor
        path={[
          { f: 100, x: 960, y: 900 },
          { f: 140, x: copy.dir === "rtl" ? 480 : 1440, y: 735 },
        ]}
        clicks={[clickAt]}
      />
    </Frame>
  );
}

function BriefScene({ copy }) {
  const head = useIn(4);
  return (
    <Frame style={{ alignItems: "center", justifyContent: "center" }}>
      <Card style={{ width: 1500, padding: "56px 70px", ...rise(head) }}>
        <Eyebrow>{copy.brief.eyebrow}</Eyebrow>
        <div style={{ marginTop: 14, fontSize: 76, fontWeight: 800, color: C.ink, lineHeight: 1.15 }}>
          {copy.brief.title}
        </div>
        <div style={{ marginTop: 8, fontSize: 36, color: C.soft, direction: "ltr", textAlign: copy.dir === "rtl" ? "right" : "left" }}>
          {copy.brief.subtitle}
        </div>
        <div style={{ marginTop: 42, fontSize: 30, fontWeight: 700, color: C.muted }}>{copy.brief.outcomesLabel}</div>
        <div style={{ marginTop: 20, display: "grid", gridTemplateColumns: "1fr 1fr", gap: "22px 48px" }}>
          {copy.brief.outcomes.map((o, i) => (
            <Outcome key={o} text={o} delay={28 + i * 14} />
          ))}
        </div>
        <div style={{ marginTop: 44, display: "flex", gap: 16 }}>
          {copy.brief.chips.map((c, i) => (
            <ChipIn key={c} delay={95 + i * 8} tone={i === 0 ? "accent" : "primary"}>
              {c}
            </ChipIn>
          ))}
        </div>
      </Card>
    </Frame>
  );
}

function Outcome({ text, delay }) {
  const p = useIn(delay);
  const check = useIn(delay + 8);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34, color: C.ink, fontWeight: 600, ...rise(p, 24) }}>
      <Check size={40} progress={check} />
      {text}
    </div>
  );
}

function ChipIn({ delay, children, tone }) {
  const p = useIn(delay, { damping: 14 });
  return (
    <span style={pop(p)}>
      <Chip tone={tone} style={{ fontSize: 30, padding: "12px 30px" }}>
        {children}
      </Chip>
    </span>
  );
}

function SyllabusScene({ copy }) {
  const head = useIn(2);
  const { modules, lessonCounts, lessonsWord } = copy.syllabus;
  return (
    <Frame>
      <div style={{ ...rise(head), display: "flex", alignItems: "baseline", gap: 28 }}>
        <Eyebrow>{copy.syllabus.eyebrow}</Eyebrow>
        <div style={{ fontSize: 60, fontWeight: 800, color: C.ink }}>{copy.syllabus.title}</div>
      </div>
      <div style={{ marginTop: 40, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 28 }}>
        {modules.map((m, i) => (
          <ModuleRow key={m} index={i} title={m} count={lessonCounts[i]} word={lessonsWord} />
        ))}
      </div>
    </Frame>
  );
}

function ModuleRow({ index, title, count, word }) {
  const frame = useCurrentFrame();
  const delay = 16 + index * 12;
  const p = useIn(delay);
  const bars = Array.from({ length: count });
  return (
    <Card style={{ padding: "28px 34px", borderRadius: 28, ...rise(p, 30) }}>
      <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 20,
            background: C.primary,
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 32,
            fontWeight: 800,
          }}
        >
          {index + 1}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 34, fontWeight: 700, color: C.ink }}>{title}</div>
          <div style={{ marginTop: 12, display: "flex", gap: 8, alignItems: "center" }}>
            {bars.map((_, j) => {
              const on = interpolate(frame, [delay + 14 + j * 4, delay + 22 + j * 4], [0, 1], clamp);
              return (
                <div
                  key={j}
                  style={{
                    height: 12,
                    width: 56 * on,
                    borderRadius: 6,
                    background: j % 2 ? C.accent : C.primarySoft,
                  }}
                />
              );
            })}
            <span style={{ marginInlineStart: 12, fontSize: 24, color: C.muted, fontWeight: 600 }}>
              {count} {word}
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}

const CODE_LINES = [
  ['import', ' express ', 'from', ' "express";'],
  ['const', ' app = express();'],
  [''],
  ['app', '.use(express.json());'],
  ['app', '.get("/health", (req, res) => res.json({ ok: true }));'],
  [''],
  ['app', '.listen(process.env.PORT ?? 3000);'],
];

function LessonsScene({ copy }) {
  const frame = useCurrentFrame();
  const card = useIn(0);
  const counter = Math.round(interpolate(frame, [20, 170], [1, 28], { ...clamp, easing: Easing.out(Easing.quad) }));
  const lineReveal = (i, start, per) => interpolate(frame, [start + i * per, start + i * per + per], [0, 1], clamp);
  return (
    <Frame style={{ flexDirection: "row", gap: 48 }}>
      <Card style={{ flex: 1, padding: "48px 56px", overflow: "hidden", ...rise(card) }}>
        <Eyebrow>{copy.lessons.eyebrow}</Eyebrow>
        <div style={{ marginTop: 12, fontSize: 56, fontWeight: 800, color: C.ink }}>{copy.lessons.title}</div>
        {copy.lessons.paragraphs.map((para, i) => {
          const r = lineReveal(i, 16, 34);
          const chars = Math.round(para.length * r);
          return (
            <p key={i} style={{ margin: "22px 0 0", fontSize: 30, lineHeight: 1.6, color: C.soft, minHeight: 96 }}>
              {para.slice(0, chars)}
            </p>
          );
        })}
        <div
          style={{
            marginTop: 26,
            borderRadius: 22,
            background: "#14201b",
            padding: "26px 32px",
            direction: "ltr",
            fontFamily: `"${FONT_NAMES.mono}", monospace`,
            fontSize: 25,
            lineHeight: 1.65,
          }}
        >
          {CODE_LINES.map((parts, i) => {
            const r = lineReveal(i, 86, 9);
            return (
              <div key={i} style={{ opacity: r, transform: `translateX(${(1 - r) * -20}px)`, whiteSpace: "pre", minHeight: 40 }}>
                <span style={{ color: "#e8b04b" }}>{parts[0]}</span>
                <span style={{ color: "#d9e6df" }}>{parts[1] ?? ""}</span>
                <span style={{ color: "#e8b04b" }}>{parts[2] ?? ""}</span>
                <span style={{ color: "#9fd3b8" }}>{parts[3] ?? ""}</span>
              </div>
            );
          })}
        </div>
      </Card>
      <div style={{ width: 470, display: "flex", flexDirection: "column", gap: 32 }}>
        <Card style={{ padding: "40px 44px", ...rise(useIn(10)) }}>
          <div style={{ fontSize: 120, fontWeight: 800, color: C.primary, lineHeight: 1 }}>
            {counter}
            <span style={{ fontSize: 50, color: C.muted }}> / 28</span>
          </div>
          <div style={{ marginTop: 10, fontSize: 30, color: C.soft, fontWeight: 600 }}>{copy.lessons.counterLabel}</div>
          <div style={{ marginTop: 24, height: 16, borderRadius: 8, background: C.sunken, overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${(counter / 28) * 100}%`, background: C.primary, borderRadius: 8 }} />
          </div>
        </Card>
        <Card style={{ padding: "36px 44px", flex: 1, ...rise(useIn(24)) }}>
          <div style={{ fontSize: 28, fontWeight: 700, color: C.muted }}>{copy.lessons.keyPointsLabel}</div>
          {copy.lessons.keyPoints.map((k, i) => (
            <Outcome key={k} text={k} delay={60 + i * 16} />
          ))}
        </Card>
      </div>
    </Frame>
  );
}

function QuizScene({ copy }) {
  const frame = useCurrentFrame();
  const card = useIn(0);
  const pickAt = 78;
  const picked = frame >= pickAt;
  const explain = useIn(pickAt + 10);
  const badge = useIn(112, { damping: 12 });
  return (
    <Frame style={{ alignItems: "center", justifyContent: "center" }}>
      <Card style={{ width: 1300, padding: "54px 64px", ...rise(card) }}>
        <Eyebrow>{copy.quizzes.eyebrow}</Eyebrow>
        <div style={{ marginTop: 16, fontSize: 50, fontWeight: 800, color: C.ink, lineHeight: 1.3 }}>
          {copy.quizzes.question}
        </div>
        <div style={{ marginTop: 36, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 22 }}>
          {copy.quizzes.options.map((o, i) => {
            const p = interpolate(frame, [14 + i * 8, 30 + i * 8], [0, 1], clamp);
            const correct = picked && i === copy.quizzes.answer;
            return (
              <div
                key={o}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 18,
                  padding: "26px 30px",
                  borderRadius: 24,
                  fontSize: 34,
                  fontWeight: 700,
                  direction: "ltr",
                  border: `3px solid ${correct ? C.success : C.border}`,
                  background: correct ? "#e3f3ea" : C.paper,
                  color: correct ? C.success : C.ink,
                  opacity: picked && !correct ? 0.55 * p + 0.0 : p,
                  transform: `translateY(${(1 - p) * 20}px) scale(${correct ? 1 + 0.03 * interpolate(frame, [pickAt, pickAt + 8, pickAt + 16], [0, 1, 0], clamp) : 1})`,
                }}
              >
                <span
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: "50%",
                    border: `3px solid ${correct ? C.success : C.border}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 24,
                    background: correct ? C.success : "transparent",
                    color: correct ? "#fff" : C.muted,
                  }}
                >
                  {correct ? "✓" : String.fromCharCode(65 + i)}
                </span>
                {o}
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: 30, fontSize: 30, color: C.soft, ...rise(explain, 16) }}>{copy.quizzes.explanation}</div>
      </Card>
      <div style={{ position: "absolute", bottom: 90, ...pop(badge) }}>
        <Chip tone="accent" style={{ fontSize: 32, padding: "16px 36px" }}>
          <Sparkle size={30} color="#8a5a07" />
          {copy.quizzes.badge}
        </Chip>
      </div>
    </Frame>
  );
}

/** Tiny thumbnails for the storyboard grid. */
function Thumb({ kind }) {
  const frame = useCurrentFrame();
  const t = frame / 30;
  const box = { position: "absolute", inset: 0, padding: 22, display: "flex", flexDirection: "column", gap: 10 };
  const bar = (w, c = C.border, h = 12) => <div style={{ width: w, height: h, borderRadius: 6, background: c }} />;
  switch (kind) {
    case 0:
      return (
        <div style={{ ...box, alignItems: "center", justifyContent: "center" }}>
          {bar("70%", C.primary, 22)}
          {bar("45%")}
        </div>
      );
    case 1:
      return (
        <div style={box}>
          {bar("55%", C.primary, 16)}
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <div style={{ width: 10, height: 10, borderRadius: 5, background: C.accent }} />
              {bar(`${70 - i * 12}%`)}
            </div>
          ))}
        </div>
      );
    case 2:
      return (
        <svg viewBox="0 0 200 110" style={{ position: "absolute", inset: 14 }}>
          {[20, 90, 160].map((x, i) => (
            <rect key={x} x={x - 18} y={40} width={36} height={30} rx={8} fill={i === 1 ? C.accent : C.primary} />
          ))}
          <path d="M38 55h34M108 55h34" stroke={C.soft} strokeWidth="3" strokeDasharray="40" strokeDashoffset={40 - ((t * 30) % 40)} />
        </svg>
      );
    case 3:
      return (
        <div style={{ ...box, background: "#14201b", borderRadius: 18 }}>
          {bar("60%", "#e8b04b", 10)}
          {bar("80%", "#9fd3b8", 10)}
          {bar("45%", "#d9e6df", 10)}
          {bar("70%", "#9fd3b8", 10)}
        </div>
      );
    case 4:
      return (
        <div style={{ ...box, alignItems: "center", justifyContent: "center" }}>
          <div style={{ fontSize: 54, fontWeight: 800, color: C.primary, direction: "ltr" }}>
            {Math.round(Math.min(1, t / 2.5) * 99)}%
          </div>
          {bar("50%")}
        </div>
      );
    case 5:
      return (
        <div style={{ ...box, flexDirection: "row" }}>
          {[C.primarySoft, C.accentSoft].map((c) => (
            <div key={c} style={{ flex: 1, background: c, borderRadius: 12, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
              {bar("80%", "rgba(0,0,0,0.15)", 10)}
              {bar("60%", "rgba(0,0,0,0.1)", 8)}
              {bar("70%", "rgba(0,0,0,0.1)", 8)}
            </div>
          ))}
        </div>
      );
    case 6:
      return (
        <svg viewBox="0 0 200 110" style={{ position: "absolute", inset: 14 }}>
          <line x1="16" y1="55" x2="184" y2="55" stroke={C.border} strokeWidth="4" />
          {[16, 72, 128, 184].map((x, i) => (
            <circle key={x} cx={x} cy={55} r={11} fill={i <= (t * 2) % 5 ? C.primary : C.border} />
          ))}
        </svg>
      );
    default:
      return (
        <div style={box}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <Check size={18} />
              {bar(`${65 - i * 10}%`)}
            </div>
          ))}
        </div>
      );
  }
}

function StoryboardScene({ copy }) {
  const head = useIn(2);
  return (
    <Frame>
      <div style={{ ...rise(head), display: "flex", alignItems: "baseline", gap: 28 }}>
        <Eyebrow>{copy.storyboard.eyebrow}</Eyebrow>
        <div style={{ fontSize: 56, fontWeight: 800, color: C.ink }}>{copy.storyboard.title}</div>
      </div>
      <div style={{ marginTop: 44, display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 30 }}>
        {copy.storyboard.scenes.map((label, i) => (
          <StoryTile key={label} index={i} label={label} />
        ))}
      </div>
    </Frame>
  );
}

function StoryTile({ index, label }) {
  const p = useIn(14 + index * 8, { damping: 14 });
  return (
    <div style={pop(p)}>
      <Card style={{ borderRadius: 26, overflow: "hidden" }}>
        <div style={{ position: "relative", height: 190, background: C.paper, margin: 14, borderRadius: 18, overflow: "hidden" }}>
          <Thumb kind={index} />
        </div>
        <div style={{ padding: "4px 24px 22px", display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: 22, fontWeight: 800, color: C.muted }}>{String(index + 1).padStart(2, "0")}</span>
          <span style={{ fontSize: 28, fontWeight: 700, color: C.ink }}>{label}</span>
        </div>
      </Card>
    </div>
  );
}

function VoiceScene({ copy }) {
  const frame = useCurrentFrame();
  const card = useIn(0);
  const words = copy.voice.caption;
  const start = 30;
  const per = 9;
  const active = Math.floor((frame - start) / per);
  const progress = interpolate(frame, [start, start + words.length * per], [0, 1], clamp);
  const BARS = 64;
  return (
    <Frame style={{ alignItems: "center", justifyContent: "center" }}>
      <Card style={{ width: 1400, padding: "54px 64px", ...rise(card) }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 76,
              height: 76,
              borderRadius: "50%",
              background: C.primary,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: `0 0 0 ${8 + 6 * Math.sin(frame / 5)}px rgba(31,92,74,0.15)`,
            }}
          >
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
            </svg>
          </div>
          <div>
            <Eyebrow>{copy.voice.eyebrow}</Eyebrow>
            <div style={{ fontSize: 40, fontWeight: 800, color: C.ink }}>{copy.voice.voice}</div>
          </div>
        </div>
        <div style={{ marginTop: 44, height: 170, display: "flex", alignItems: "center", gap: 8, direction: "ltr" }}>
          {Array.from({ length: BARS }).map((_, i) => {
            const played = i / BARS < progress;
            const h =
              24 +
              110 *
                Math.abs(Math.sin(i * 0.55 + frame / 4) * Math.cos(i * 0.21 + frame / 9)) *
                (played || frame < start ? 1 : 0.45);
            return (
              <div
                key={i}
                style={{ flex: 1, height: h, borderRadius: 6, background: played ? C.primary : C.border }}
              />
            );
          })}
        </div>
        <div style={{ marginTop: 40, fontSize: 46, lineHeight: 1.6, fontWeight: 600, display: "flex", flexWrap: "wrap", gap: "6px 14px" }}>
          {words.map((w, i) => (
            <span
              key={i}
              style={{
                padding: "0 10px",
                borderRadius: 12,
                background: i === active ? C.ink : "transparent",
                color: i === active ? C.paper : i < active ? C.ink : C.muted,
              }}
            >
              {w}
            </span>
          ))}
        </div>
      </Card>
    </Frame>
  );
}

function VideoScene({ copy }) {
  const frame = useCurrentFrame();
  const card = useIn(0);
  const pct = interpolate(frame, [20, 120], [0, 100], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const done = pct >= 100;
  const doneIn = useIn(124, { damping: 12 });
  // A mini lesson video playing inside the player frame.
  const nodes = [0, 1, 2];
  return (
    <Frame style={{ alignItems: "center", justifyContent: "center" }}>
      <Card style={{ width: 1360, padding: 30, ...rise(card) }}>
        <div
          style={{
            position: "relative",
            height: 560,
            borderRadius: 26,
            overflow: "hidden",
            background: `linear-gradient(135deg, ${C.primary}, #143d31)`,
          }}
        >
          <div style={{ position: "absolute", top: 60, left: 0, right: 0, textAlign: "center", color: "#fff", fontSize: 48, fontWeight: 800 }}>
            {copy.video.sceneTitle}
          </div>
          <svg viewBox="0 0 1300 400" style={{ position: "absolute", inset: "130px 0 0 0", direction: "ltr" }}>
            {nodes.map((n) => {
              const x = 230 + n * 420;
              const appear = interpolate(frame, [10 + n * 18, 28 + n * 18], [0, 1], clamp);
              return (
                <g key={n} opacity={appear} transform={`translate(${x} 170) scale(${0.8 + 0.2 * appear})`}>
                  <rect x={-140} y={-70} width={280} height={140} rx={28} fill={n === 1 ? C.accent : "rgba(255,255,255,0.12)"} stroke="rgba(255,255,255,0.4)" strokeWidth="3" />
                  <circle cx={0} cy={0} r={22} fill={n === 1 ? C.primary : "#fff"} />
                </g>
              );
            })}
            {[0, 1].map((n) => {
              const draw = interpolate(frame, [40 + n * 20, 70 + n * 20], [0, 1], clamp);
              const x1 = 370 + n * 420;
              return (
                <line key={n} x1={x1} y1={170} x2={x1 + 140 * draw} y2={170} stroke="#fff" strokeWidth="6" strokeLinecap="round" />
              );
            })}
            <circle
              cx={interpolate(frame % 90, [0, 90], [230, 1070])}
              cy={170}
              r={12}
              fill={C.accent}
              opacity={interpolate(frame, [80, 95], [0, 1], clamp)}
            />
          </svg>
          {done ? (
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: `rgba(20,32,27,${0.45 * doneIn})`,
              }}
            >
              <div style={{ ...pop(doneIn), display: "flex", alignItems: "center", gap: 18, background: "#fff", borderRadius: 999, padding: "20px 40px" }}>
                <Check size={48} />
                <span style={{ fontSize: 40, fontWeight: 800, color: C.ink }}>{copy.video.done}</span>
                <span style={{ fontSize: 30, fontWeight: 700, color: C.muted, direction: "ltr" }}>MP4 · 1080p</span>
              </div>
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 24, padding: "28px 14px 8px" }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 30, fontWeight: 700, color: C.ink }}>{copy.video.lesson}</div>
            <div style={{ marginTop: 16, height: 16, borderRadius: 8, background: C.sunken, overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${pct}%`, background: done ? C.success : C.primary }} />
            </div>
          </div>
          <div style={{ fontSize: 34, fontWeight: 800, color: done ? C.success : C.primary, minWidth: 220, textAlign: "end" }}>
            {done ? copy.video.done : `${Math.round(pct)}%`}
          </div>
        </div>
      </Card>
    </Frame>
  );
}

function PublishScene({ copy }) {
  const frame = useCurrentFrame();
  const card = useIn(0);
  const clickAt = 52;
  const live = frame >= clickAt + 4;
  const liveIn = useIn(clickAt + 4, { damping: 11 });
  const students = Math.round(interpolate(frame, [clickAt + 20, 165], [0, 1240], { ...clamp, easing: Easing.out(Easing.cubic) }));
  const confetti = Array.from({ length: 28 });
  return (
    <Frame style={{ alignItems: "center", justifyContent: "center" }}>
      <Card style={{ width: 1400, overflow: "hidden", ...rise(card) }}>
        <div style={{ height: 230, position: "relative", background: `linear-gradient(120deg, ${C.primary}, #2f7a62 60%, ${C.accent})` }}>
          <div style={{ position: "absolute", insetInlineStart: 56, bottom: 36, color: "#fff" }}>
            <div style={{ fontSize: 26, fontWeight: 700, opacity: 0.85, direction: "ltr", textAlign: copy.dir === "rtl" ? "right" : "left" }}>
              {copy.brief.subtitle}
            </div>
            <div style={{ fontSize: 64, fontWeight: 800 }}>{copy.brief.title}</div>
          </div>
          <div style={{ position: "absolute", insetInlineEnd: 50, top: 40, ...pop(liveIn) }}>
            {live ? (
              <Chip style={{ background: "#fff", color: C.success, fontSize: 30 }}>
                <span style={{ width: 14, height: 14, borderRadius: 7, background: C.success }} />
                {copy.publish.live}
              </Chip>
            ) : null}
          </div>
        </div>
        <div style={{ padding: "40px 56px", display: "flex", alignItems: "center", gap: 28 }}>
          {copy.publish.stats.map(([n, l], i) => {
            const p = interpolate(frame, [10 + i * 7, 26 + i * 7], [0, 1], clamp);
            return (
              <div key={l} style={{ flex: 1, opacity: p, transform: `translateY(${(1 - p) * 16}px)` }}>
                <div style={{ fontSize: 60, fontWeight: 800, color: C.ink }}>{n}</div>
                <div style={{ fontSize: 26, fontWeight: 600, color: C.muted }}>{l}</div>
              </div>
            );
          })}
          <div
            style={{
              padding: "24px 44px",
              borderRadius: 999,
              background: live ? C.success : C.ink,
              color: "#fff",
              fontSize: 32,
              fontWeight: 800,
              transform: `scale(${interpolate(frame, [clickAt, clickAt + 5, clickAt + 12], [1, 0.93, 1], clamp)})`,
              display: "flex",
              alignItems: "center",
              gap: 14,
            }}
          >
            {live ? <Check size={34} color="rgba(255,255,255,0.25)" /> : null}
            {live ? copy.publish.eyebrow : copy.publish.button}
          </div>
        </div>
        <div style={{ padding: "0 56px 40px", fontSize: 34, color: C.soft, fontWeight: 600, opacity: live ? 1 : 0 }}>
          <span style={{ color: C.primary, fontWeight: 800 }}>{students.toLocaleString("en")}</span> {copy.publish.enrolled}
        </div>
      </Card>
      {confetti.map((_, i) => {
        const t = frame - clickAt - 4;
        if (t < 0) return null;
        const angle = (i / confetti.length) * Math.PI * 2;
        const dist = 260 + (i % 5) * 70;
        const p = Math.min(1, t / 40);
        const x = 960 + Math.cos(angle) * dist * p;
        const y = 540 + Math.sin(angle) * dist * p + t * t * 0.08;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: 18,
              height: 10,
              borderRadius: 3,
              background: [C.accent, C.primary, C.success, C.danger][i % 4],
              transform: `rotate(${i * 37 + t * 9}deg)`,
              opacity: interpolate(t, [0, 5, 55, 75], [0, 1, 1, 0], clamp),
            }}
          />
        );
      })}
      <Cursor
        path={[
          { f: 14, x: 960, y: 980 },
          { f: 46, x: copy.dir === "rtl" ? 440 : 1440, y: 655 },
        ]}
        clicks={[clickAt]}
      />
    </Frame>
  );
}

function OutroScene({ copy }) {
  const logo = useIn(4, { damping: 12 });
  const title = useIn(14);
  const sub = useIn(26);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 40 }}>
      <div style={pop(logo)}>
        <Logo size={130} />
      </div>
      <div style={{ ...rise(title), fontSize: 96, fontWeight: 800, color: C.ink, textAlign: "center" }}>{copy.outro.title}</div>
      <div style={{ ...rise(sub), fontSize: 44, fontWeight: 600, color: C.primary }}>{copy.outro.sub}</div>
    </AbsoluteFill>
  );
}

const SCENE_COMPONENTS = {
  intro: IntroScene,
  idea: IdeaScene,
  brief: BriefScene,
  syllabus: SyllabusScene,
  lessons: LessonsScene,
  quizzes: QuizScene,
  storyboard: StoryboardScene,
  voice: VoiceScene,
  video: VideoScene,
  publish: PublishScene,
  outro: OutroScene,
};

// --- Composition ----------------------------------------------------------------------------

/** @param {{ language?: "ar" | "en" }} props */
export function CourseBuildShowcase({ language = "en" }) {
  ensureFonts();
  const lang = language === "ar" ? "ar" : "en";
  const dir = lang === "ar" ? "rtl" : "ltr";
  const copy = { ...SHOWCASE_COPY[lang], dir };
  const fontFamily =
    lang === "ar"
      ? `"${FONT_NAMES.arabic}", "${FONT_NAMES.latin}", sans-serif`
      : `"${FONT_NAMES.latin}", "${FONT_NAMES.arabic}", sans-serif`;

  return (
    <AbsoluteFill style={{ fontFamily, direction: dir, color: C.ink }}>
      <Backdrop />
      <TransitionSeries>
        {SCENES.flatMap((scene, i) => {
          const Scene = SCENE_COMPONENTS[scene.id];
          const items = [
            <TransitionSeries.Sequence key={scene.id} durationInFrames={scene.frames}>
              <Scene copy={copy} />
            </TransitionSeries.Sequence>,
          ];
          if (i < SCENES.length - 1) {
            const presentation =
              i === 0 || i === SCENES.length - 2
                ? fade()
                : slide({ direction: dir === "rtl" ? "from-left" : "from-right" });
            items.push(
              <TransitionSeries.Transition
                key={`${scene.id}-t`}
                presentation={presentation}
                timing={linearTiming({ durationInFrames: T })}
              />,
            );
          }
          return items;
        })}
      </TransitionSeries>
      <Stepper copy={copy} />
    </AbsoluteFill>
  );
}
