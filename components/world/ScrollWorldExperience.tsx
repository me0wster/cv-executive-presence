"use client";

import { WorldChapterRail } from "@/components/world/WorldChapterRail";
import { WorldChapterSections } from "@/components/world/WorldChapterSections";
import { MapCredits, WorldFooter } from "@/components/world/WorldFooter";
import { WorldNav } from "@/components/world/WorldNav";
import { createScrollConductor } from "@/lib/world/scroll-conductor";
import type { ScrollProgressState } from "@/lib/world/types";
import { getChapterIndex, worldConfig } from "@/lib/world/world-config";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

const ScrollWorldCanvas = dynamic(
  () =>
    import("@/components/world/ScrollWorldCanvas").then(
      (mod) => mod.ScrollWorldCanvas,
    ),
  { ssr: false },
);

const initialProgress: ScrollProgressState = {
  smooth: 0,
  smoothIndex: 0,
  smoothNext: 0,
};

/** Fraction of the viewport height used as the "reading line" for the active chapter. */
const READING_LINE = 0.35;

interface ScrollWorldExperienceProps {
  /** Month the page was rendered, e.g. "Dec 2026". */
  currentMonth: string;
}

export function ScrollWorldExperience({
  currentMonth,
}: ScrollWorldExperienceProps) {
  const pageRef = useRef<HTMLDivElement>(null);
  const worldProgressRef = useRef<
    ((progress: ScrollProgressState) => void) | null
  >(null);
  const latestProgressRef = useRef<ScrollProgressState>(initialProgress);
  const [activeChapter, setActiveChapter] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  // Panels hidden to show the city. Not remembered, so a visit never starts on
  // what looks like an empty page. Without motion there is no city to show.
  const [cityViewOn, setCityView] = useState(false);
  const cityView = cityViewOn && !reducedMotion;

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("scroll-world-active");
    return () => root.classList.remove("scroll-world-active");
  }, []);

  // Drives the 3D world (camera + lighting) from scroll position.
  useEffect(() => {
    const sections = Array.from(
      document.querySelectorAll<HTMLElement>("[data-cam]"),
    );
    if (!sections.length) return;

    const conductor = createScrollConductor({
      sections,
      reducedMotion,
      onUpdate: (state) => {
        latestProgressRef.current = state;
        worldProgressRef.current?.(state);
      },
    });

    conductor.start();
    return () => conductor.destroy();
  }, [reducedMotion]);

  // Drives the UI: which chapter is being read, and overall reading progress.
  // Kept separate from the camera anchors (which sit at section centres) so the
  // nav highlights the section whose content is actually on screen.
  useEffect(() => {
    const sections = worldConfig.chapters
      .map((chapter) => document.getElementById(chapter.id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (!sections.length) return;

    let frame = 0;
    const measure = () => {
      frame = 0;
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      const progress = Math.min(1, Math.max(0, window.scrollY / max));
      pageRef.current?.style.setProperty("--world-progress", String(progress));

      let index = 0;
      if (window.scrollY >= max - 2) {
        index = sections.length - 1;
      } else {
        const line = window.innerHeight * READING_LINE;
        sections.forEach((section, i) => {
          if (section.getBoundingClientRect().top <= line) index = i;
        });
      }
      setActiveChapter(index);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  const navigateToChapter = useCallback(
    (target: string | number) => {
      const index =
        typeof target === "number" ? target : getChapterIndex(String(target));
      if (index < 0) return;
      // Bring the panels back first: a hidden section cannot take focus.
      flushSync(() => setCityView(false));
      const id = worldConfig.chapters[index].id;
      const behavior: ScrollBehavior = reducedMotion ? "auto" : "smooth";

      if (index === 0) {
        window.scrollTo({ top: 0, behavior });
        history.replaceState(null, "", window.location.pathname);
      } else {
        document.getElementById(id)?.scrollIntoView({ behavior, block: "start" });
        history.replaceState(null, "", `#${id}`);
      }

      // Move focus to the section for keyboard and screen-reader users without
      // causing a second scroll jump.
      const section = document.getElementById(id);
      section?.focus({ preventScroll: true });
    },
    [reducedMotion],
  );

  return (
    <div
      ref={pageRef}
      data-city-view={cityView || undefined}
      className="scroll-world-root relative min-h-screen"
    >
      <a href="#main" className="world-skip-link">
        Skip to content
      </a>
      <div id="world-vignette" aria-hidden="true" />
      <div id="world-grain" aria-hidden="true" />

      <ScrollWorldCanvas
        progressSinkRef={worldProgressRef}
        latestProgressRef={latestProgressRef}
        enabled={!reducedMotion}
      />

      <div className="world-page relative z-10">
        <WorldNav
          activeChapter={activeChapter}
          onNavigate={navigateToChapter}
          cityView={cityView}
          onCityViewChange={reducedMotion ? undefined : setCityView}
        />
        <WorldChapterRail
          activeChapter={activeChapter}
          onNavigate={navigateToChapter}
        />
        <main id="main" tabIndex={-1} className="outline-none">
          <WorldChapterSections
            currentMonth={currentMonth}
            reducedMotion={reducedMotion}
            onNavigate={navigateToChapter}
          />
        </main>
        <WorldFooter
          year={currentMonth.split(" ")[1]}
          onNavigate={navigateToChapter}
        />
        {cityView ? (
          <div className="world-city-bar fixed inset-x-4 bottom-4 z-40 flex flex-col items-center gap-3">
            {/* The header button has no room for its label on phones. */}
            <button
              type="button"
              onClick={() => setCityView(false)}
              className="btn-primary world-focus md:hidden"
            >
              Show CV
            </button>
            <p className="world-scrim px-3 py-1.5 text-center text-[11px] text-[var(--world-bone-dim)]">
              <MapCredits />
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
