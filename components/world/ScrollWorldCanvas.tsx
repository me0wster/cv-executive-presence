import { useEffect, useRef, type RefObject } from "react";
import { getSceneColors, getTheme } from "@/lib/theme/themes";
import { useTheme } from "@/lib/theme/use-theme";
import { createWorldRuntime } from "@/lib/world/create-world-runtime";
import type { ScrollProgressState } from "@/lib/world/types";

interface ScrollWorldCanvasProps {
  progressSinkRef: RefObject<
    ((progress: ScrollProgressState) => void) | null
  >;
  latestProgressRef: RefObject<ScrollProgressState | null>;
  /** Called if the 3D scene cannot start (no WebGL, say). */
  onUnavailable: (unavailable: true) => void;
}

export function ScrollWorldCanvas({
  progressSinkRef,
  latestProgressRef,
  onUnavailable,
}: ScrollWorldCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<ReturnType<typeof createWorldRuntime> | null>(null);
  const [theme] = useTheme();
  const themeRef = useRef(theme);

  // Recolour the live scene when the theme changes (no rebuild needed).
  // Declared before the runtime effect so `themeRef` is current when it runs.
  useEffect(() => {
    themeRef.current = theme;
    runtimeRef.current?.setColors(getSceneColors(getTheme(theme)));
  }, [theme]);

  useEffect(() => {
    if (!canvasRef.current) return;

    let runtime: ReturnType<typeof createWorldRuntime>;
    try {
      runtime = createWorldRuntime({
        canvas: canvasRef.current,
        colors: getSceneColors(getTheme(themeRef.current)),
      });
    } catch (error) {
      // The city is decoration: without it the CV still has to work.
      console.warn("The 3D city could not start", error);
      onUnavailable(true);
      return;
    }
    runtimeRef.current = runtime;
    progressSinkRef.current = runtime.update;
    if (latestProgressRef.current) {
      runtime.update(latestProgressRef.current);
    }

    window.addEventListener("resize", runtime.resize, { passive: true });

    const onPointerMove = (event: PointerEvent) => {
      runtime.setPointer(
        (event.clientX / window.innerWidth) * 2 - 1,
        -((event.clientY / window.innerHeight) * 2 - 1)
      );
    };

    if (window.matchMedia("(pointer: fine)").matches) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
    }

    return () => {
      window.removeEventListener("resize", runtime.resize);
      window.removeEventListener("pointermove", onPointerMove);
      progressSinkRef.current = null;
      runtime.dispose();
      runtimeRef.current = null;
    };
  }, [latestProgressRef, progressSinkRef, onUnavailable]);

  return (
    <canvas
      ref={canvasRef}
      id="scroll-world-canvas"
      aria-hidden="true"
      className="fixed inset-x-0 top-0 z-0 block h-lvh w-full"
    />
  );
}
