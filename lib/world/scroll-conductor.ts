import { clamp, damp } from "@/lib/world/math";
import type { ScrollProgressState } from "@/lib/world/types";

/** How quickly the camera catches up with the scroll position. */
const DAMPING = 5.2;

interface ScrollConductorOptions {
  sections: HTMLElement[];
  reducedMotion?: boolean;
  onUpdate?: (state: ScrollProgressState) => void;
}

interface ScrollConductor {
  start: () => void;
  destroy: () => void;
}

function segment(progress: number, count: number) {
  const last = count - 1;
  const index = clamp(Math.floor(progress), 0, last);
  return { index, next: Math.min(last, index + 1) };
}

export function createScrollConductor(
  options: ScrollConductorOptions
): ScrollConductor {
  const sections = options.sections;

  const reduce = Boolean(options.reducedMotion);
  const onUpdate = options.onUpdate ?? (() => undefined);

  let anchors: number[] = [];
  let exact = 0;
  let smooth = 0;
  let frame = 0;
  let lastTime = 0;
  let dirty = true;
  let widthAtMeasure = 0;
  // Fonts and panels change the sections' heights after the first measure.
  const resizeObserver = new ResizeObserver(() => {
    measure();
    readScroll();
  });

  function measure() {
    const max = Math.max(
      1,
      document.documentElement.scrollHeight - window.innerHeight
    );
    widthAtMeasure = window.innerWidth;
    anchors = sections.map((element, index) => {
      if (index === 0) return 0;
      if (index === sections.length - 1) return max;
      const value =
        element.offsetTop + element.offsetHeight * 0.5 - window.innerHeight * 0.5;
      return clamp(value, 0, max);
    });

    for (let index = 1; index < anchors.length; index += 1) {
      anchors[index] = Math.max(anchors[index], anchors[index - 1] + 1);
    }
  }

  function progressAt(y: number) {
    y = Math.max(0, y);

    for (let index = 0; index < anchors.length - 1; index += 1) {
      if (y <= anchors[index + 1]) {
        return index + (y - anchors[index]) / (anchors[index + 1] - anchors[index]);
      }
    }

    return anchors.length - 1;
  }

  function state(): ScrollProgressState {
    const smoothSegment = segment(smooth, sections.length);
    return {
      smooth,
      smoothIndex: smoothSegment.index,
      smoothNext: smoothSegment.next,
    };
  }

  function readScroll() {
    exact = progressAt(window.scrollY);
  }

  function tick(now: number) {
    const dt = lastTime ? Math.min((now - lastTime) / 1000, 1 / 30) : 1 / 60;
    lastTime = now;

    const previousSmooth = smooth;
    smooth = reduce ? exact : damp(smooth, exact, DAMPING, dt);
    if (Math.abs(smooth - exact) < 0.0001) smooth = exact;

    if (dirty || smooth !== previousSmooth) {
      dirty = false;
      onUpdate(state());
    }

    frame = requestAnimationFrame(tick);
  }

  function onResize() {
    const widthChanged = window.innerWidth !== widthAtMeasure;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    if (coarse && !widthChanged) return;
    measure();
    readScroll();
  }

  function onVisibility() {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = 0;
      return;
    }
    if (!frame) frame = requestAnimationFrame(tick);
    readScroll();
  }

  function start() {
    measure();
    exact = progressAt(window.scrollY);
    smooth = exact;

    window.addEventListener("scroll", readScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("orientationchange", onResize, { passive: true });
    window.addEventListener("pageshow", onResize);
    window.addEventListener("hashchange", onResize);
    document.addEventListener("visibilitychange", onVisibility);

    sections.forEach((section) => resizeObserver.observe(section));

    frame = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;

    window.removeEventListener("scroll", readScroll);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("orientationchange", onResize);
    window.removeEventListener("pageshow", onResize);
    window.removeEventListener("hashchange", onResize);
    document.removeEventListener("visibilitychange", onVisibility);
    resizeObserver.disconnect();
  }

  return { start, destroy: stop };
}
