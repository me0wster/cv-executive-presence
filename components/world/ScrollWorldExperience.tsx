"use client";

import { WorldChapterRail } from "@/components/world/WorldChapterRail";
import { WorldChapterSections } from "@/components/world/WorldChapterSections";
import { MapCredits, WorldFooter } from "@/components/world/WorldFooter";
import { WorldNav } from "@/components/world/WorldNav";
import { createScrollConductor } from "@/lib/world/scroll-conductor";
import { worldChapters } from "@/lib/world/chapters";
import type { ScrollProgressState } from "@/lib/world/types";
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
  // Null until the preference has been read, so the 3D code is never fetched
  // for someone who does not want motion.
  const [motionPreference, setReducedMotion] = useState<boolean | null>(null);
  const reducedMotion = motionPreference === true;
  const [sceneFailed, setSceneFailed] = useState(false);
  // Panels hidden to show the city. Not remembered, so a visit never starts on
  // what looks like an empty page. Without motion or WebGL there is no city.
  const [cityViewOn, setCityView] = useState(false);
  const hasCity = !reducedMotion && !sceneFailed;
  const cityView = cityViewOn && hasCity;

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
    const sections = worldChapters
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
    (id: string) => {
      // Bring the panels back first: a hidden section cannot take focus.
      flushSync(() => setCityView(false));
      const behavior: ScrollBehavior = reducedMotion ? "auto" : "smooth";
      const section = document.getElementById(id);

      if (id === worldChapters[0].id) {
        window.scrollTo({ top: 0, behavior });
        history.replaceState(null, "", window.location.pathname + window.location.search);
      } else {
        section?.scrollIntoView({ behavior, block: "start" });
        history.replaceState(null, "", `#${id}`);
      }

      // Move focus to the section for keyboard and screen-reader users without
      // causing a second scroll jump.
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

      {motionPreference === false ? (
        <ScrollWorldCanvas
          progressSinkRef={worldProgressRef}
          latestProgressRef={latestProgressRef}
          onUnavailable={setSceneFailed}
        />
      ) : null}

      <div className="world-page relative z-10">
        <WorldNav
          activeChapter={activeChapter}
          onNavigate={navigateToChapter}
          cityView={cityView}
          onCityViewChange={hasCity ? setCityView : undefined}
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
              onClick={() => {
                // This button is about to go: put focus back on the content.
                flushSync(() => setCityView(false));
                document.getElementById(worldChapters[activeChapter].id)?.focus({ preventScroll: true });
              }}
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
