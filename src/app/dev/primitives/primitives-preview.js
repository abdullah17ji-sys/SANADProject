"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { BookOpen } from "lucide-react";
import { useLocaleSwitcher } from "@/components/locale-provider";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { Tag } from "@/components/ui/tag";
import { SectionHead } from "@/components/ui/section-head";
import { StatsRow } from "@/components/ui/stats-row";
import { ProgressBar, StepBar } from "@/components/ui/progress";
import { CrenellatedEdge } from "@/components/ui/crenellated-edge";
import {
  EmptyCard,
  InlineError,
  SkeletonRow,
  Toast,
} from "@/components/ui/states";

function Sample({ label, children }) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm font-semibold text-ink-muted">{label}</p>
      {children}
    </div>
  );
}

export function PrimitivesPreview() {
  const t = useTranslations("DevPrimitives");
  const format = useFormatter();
  const { locale, setLocale } = useLocaleSwitcher();
  const [toastOpen, setToastOpen] = useState(true);
  const percent = (value) => format.number(value / 100, { style: "percent" });
  const question = t("progress.question", {
    current: format.number(2),
    total: format.number(5),
  });

  return (
    <main className="min-h-screen bg-paper text-ink">
      <div className="mx-auto flex max-w-5xl flex-col gap-16 px-5 py-12">
        <header className="flex flex-wrap items-end justify-between gap-6">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-5xl">{t("title")}</h1>
            <p className="max-w-prose text-base text-ink-soft">{t("intro")}</p>
          </div>
          <div role="group" aria-label={t("language")} className="flex gap-2">
            <Pill active={locale === "ar"} onClick={() => setLocale("ar")}>
              <span lang="ar">{t("arabic")}</span>
            </Pill>
            <Pill active={locale === "en"} onClick={() => setLocale("en")}>
              <span lang="en">{t("english")}</span>
            </Pill>
          </div>
        </header>

        <section className="flex flex-col gap-6">
          <SectionHead title={t("sections.buttons")} />
          <Sample label={t("onLight")}>
            <div className="flex flex-wrap gap-3">
              <Button kind="gold">{t("buttons.gold")}</Button>
              <Button kind="green">{t("buttons.green")}</Button>
              <Button kind="outline">{t("buttons.outline")}</Button>
              <Button kind="dark">{t("buttons.dark")}</Button>
              <Button kind="gold" disabled>
                {t("buttons.disabled")}
              </Button>
            </div>
          </Sample>
        </section>

        <section className="flex flex-col gap-6">
          <SectionHead title={t("sections.pills")} />
          <Sample label={t("onLight")}>
            <div
              role="group"
              aria-label={t("sections.pills")}
              className="flex flex-wrap gap-2"
            >
              <Pill active>{t("pills.all")}</Pill>
              <Pill>{t("pills.published")}</Pill>
              <Pill>{t("pills.drafts")}</Pill>
            </div>
          </Sample>
        </section>

        <section className="flex flex-col gap-6">
          <SectionHead title={t("sections.tags")} />
          <div className="flex flex-wrap items-center gap-2">
            <Tag tone="green">{t("tags.published")}</Tag>
            <Tag>{t("tags.draft")}</Tag>
            <Tag tone="gold">{t("tags.lowScore")}</Tag>
            <Tag tone="info">{t("tags.info")}</Tag>
            <Tag tone="danger">{t("tags.live")}</Tag>
            <span className="rounded-lg bg-surface-green p-3">
              <Tag tone="light">{t("tags.newStudent")}</Tag>
            </span>
          </div>
        </section>

        <section className="flex flex-col gap-6">
          <SectionHead
            title={t("sections.sectionHead")}
            link={{
              href: "/dev/primitives",
              label: t("sectionHead.allCourses"),
            }}
          />
          <SectionHead
            as="h3"
            title={t("sectionHead.courses")}
            meta={t("sectionHead.meta")}
            link={{
              href: "/dev/primitives",
              label: t("sectionHead.allCourses"),
            }}
          />
        </section>

        <section className="flex flex-col gap-6">
          <SectionHead title={t("sections.stats")} />
          <StatsRow
            items={[
              {
                key: "revenue",
                value: format.number(597),
                label: t("stats.revenue"),
                hint: t("stats.revenueHint"),
              },
              {
                key: "enrolments",
                value: format.number(12),
                label: t("stats.enrolments"),
                hint: t("stats.enrolmentsHint"),
              },
              {
                key: "quiz",
                value: percent(72),
                label: t("stats.quiz"),
                hint: t("stats.quizHint"),
              },
              {
                key: "materials",
                value: percent(56),
                label: t("stats.materials"),
                hint: t("stats.materialsHint"),
              },
            ]}
          />
        </section>

        <section className="flex flex-col gap-6">
          <SectionHead title={t("sections.progress")} />
          <Sample label={t("onLight")}>
            <div className="flex max-w-md flex-col gap-5">
              <div className="flex items-center gap-4">
                <ProgressBar
                  percent={40}
                  label={t("progress.course")}
                  className="flex-1"
                />
                <span className="text-sm text-ink-soft">
                  {t("progress.percentDone", { percent: format.number(40) })}
                </span>
              </div>
              <StepBar
                total={5}
                done={2}
                current={2}
                label={t("progress.step", {
                  current: format.number(3),
                  total: format.number(5),
                })}
              />
            </div>
          </Sample>
        </section>

        <section className="flex flex-col gap-6">
          <SectionHead title={t("sections.edges")} />
          <Sample label={t("onGreen")}>
            <div>
              <div
                data-surface="green"
                className="flex flex-col gap-6 rounded-t-2xl bg-surface-green p-8 text-on-green"
              >
                <nav
                  aria-label={t("studentNav")}
                  className="flex flex-wrap gap-2"
                >
                  <Pill href="/dev/primitives" surface="green">
                    {t("pills.home")}
                  </Pill>
                  <Pill href="/dev/primitives" surface="green">
                    {t("pills.explore")}
                  </Pill>
                  <Pill href="/dev/primitives" surface="green" active>
                    {t("pills.learning")}
                  </Pill>
                  <Pill href="/dev/primitives" surface="green">
                    {t("pills.certificates")}
                  </Pill>
                </nav>
                <div className="flex max-w-md items-center gap-4">
                  <ProgressBar
                    percent={40}
                    label={t("progress.course")}
                    surface="green"
                    className="flex-1"
                  />
                  <span className="text-sm">
                    {t("progress.percentDone", { percent: format.number(40) })}
                  </span>
                </div>
                <div className="flex max-w-md flex-col gap-2">
                  <StepBar
                    total={5}
                    done={1}
                    current={1}
                    surface="green"
                    label={question}
                  />
                  <p className="text-sm">{question}</p>
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button kind="gold" surface="green">
                    {t("buttons.gold")}
                  </Button>
                  <Button kind="outline" surface="green">
                    {t("buttons.outline")}
                  </Button>
                </div>
              </div>
              <CrenellatedEdge />
            </div>
          </Sample>
          <div className="flex h-64">
            <div className="w-40 rounded-s-2xl bg-surface-green" />
            <CrenellatedEdge orientation="vertical" />
          </div>
        </section>

        <section className="flex flex-col gap-6">
          <SectionHead title={t("sections.states")} />
          <EmptyCard
            icon={BookOpen}
            title={t("states.emptyTitle")}
            body={t("states.emptyBody")}
            action={
              <Button href="/dev/primitives">{t("states.emptyAction")}</Button>
            }
          />
          <div role="status" className="divide-y divide-border">
            <span className="sr-only">{t("states.loading")}</span>
            <SkeletonRow />
            <SkeletonRow lines={3} />
          </div>
          <InlineError
            title={t("states.errorTitle")}
            action={<Button kind="outline">{t("states.retry")}</Button>}
          >
            {t("states.errorBody")}
          </InlineError>
          <div className="flex flex-wrap items-center gap-4">
            <Button kind="dark" onClick={() => setToastOpen(true)}>
              {t("states.showToast")}
            </Button>
            {toastOpen ? (
              <Toast
                onDismiss={() => setToastOpen(false)}
                dismissLabel={t("states.dismiss")}
              >
                {t("states.toast")}
              </Toast>
            ) : null}
          </div>
        </section>
      </div>
    </main>
  );
}
