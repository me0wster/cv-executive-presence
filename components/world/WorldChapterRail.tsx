"use client";

import { worldConfig } from "@/lib/world/world-config";
import { cn } from "@/lib/utils";

interface WorldChapterRailProps {
  activeChapter: number;
  onNavigate: (index: number) => void;
}

export function WorldChapterRail({
  activeChapter,
  onNavigate,
}: WorldChapterRailProps) {
  const chapters = worldConfig.chapters;
  // The hero already shows the full chapter index, so the rail only appears
  // once the reader has moved into the content (and never overlaps the portrait).
  const visible = activeChapter > 0;

  return (
    <nav
      className={cn(
        "world-rail fixed right-[calc(var(--world-pad)*0.5)] top-1/2 z-40 hidden -translate-y-1/2 flex-col gap-1 transition-opacity duration-500 xl:flex",
        visible ? "opacity-100" : "pointer-events-none opacity-0",
      )}
      aria-label="Chapter progress"
      aria-hidden={!visible}
    >
      {chapters.map((chapter, index) => {
        const isActive = activeChapter === index;
        const isPast = index < activeChapter;
        return (
          <button
            key={chapter.id}
            type="button"
            tabIndex={visible ? 0 : -1}
            onClick={() => onNavigate(index)}
            className="world-focus group flex h-7 items-center justify-end gap-3 rounded-sm"
            aria-label={`Go to ${chapter.label}`}
            aria-current={isActive ? "location" : undefined}
          >
            <span
              className={cn(
                "text-[9px] uppercase tracking-[0.22em] transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100",
                isActive
                  ? "text-[var(--world-bone)] opacity-100"
                  : "text-[var(--world-muted)] opacity-0",
              )}
            >
              {chapter.label}
            </span>
            <span
              className={cn(
                "h-2 w-2 rounded-full border transition-all duration-300",
                isActive
                  ? "scale-125 border-[var(--world-brass)] bg-[var(--world-brass)] shadow-[0_0_10px_var(--world-brass)]"
                  : isPast
                    ? "border-[var(--world-brass)]/50 bg-[var(--world-brass)]/30"
                    : "border-[var(--world-bone-dim)]/40 group-hover:border-[var(--world-bone)]",
              )}
            />
          </button>
        );
      })}
    </nav>
  );
}
