"use client";

import { worldChapters as chapters } from "@/lib/world/chapters";
import { cn, isPlainClick } from "@/lib/utils";

interface WorldChapterRailProps {
  activeChapter: number;
  onNavigate: (id: string) => void;
}

export function WorldChapterRail({
  activeChapter,
  onNavigate,
}: WorldChapterRailProps) {
  // The hero already shows the full chapter index, so the rail only appears
  // once the reader has moved into the content (and never overlaps the portrait).
  const visible = activeChapter > 0;

  return (
    <nav
      className={cn(
        "world-rail world-scrim fixed right-[calc(var(--world-pad)*0.5)] top-1/2 z-40 hidden -translate-y-1/2 flex-col gap-1 px-3 py-2 transition-opacity duration-500 xl:flex",
        visible ? "opacity-100" : "pointer-events-none opacity-0",
      )}
      aria-label="Chapter progress"
      aria-hidden={!visible}
    >
      {chapters.map((chapter, index) => {
        const isActive = activeChapter === index;
        const isPast = index < activeChapter;
        return (
          <a
            key={chapter.id}
            href={`#${chapter.id}`}
            tabIndex={visible ? 0 : -1}
            onClick={(event) => {
              if (!isPlainClick(event)) return;
              event.preventDefault();
              onNavigate(chapter.id);
            }}
            className="world-focus group flex h-7 items-center justify-end gap-3 rounded-sm"
            aria-label={`Go to ${chapter.label}`}
            aria-current={isActive ? "location" : undefined}
          >
            <span
              className={cn(
                // Inactive labels collapse, so the rail's backing only fits the
                // dots and the current label; they open on hover and focus.
                "overflow-hidden whitespace-nowrap text-[9px] uppercase tracking-[0.22em] transition-all duration-300 group-hover:max-w-48 group-hover:opacity-100 group-focus-visible:max-w-48 group-focus-visible:opacity-100",
                isActive
                  ? "max-w-48 text-[var(--world-bone)] opacity-100"
                  : "max-w-0 text-[var(--world-muted)] opacity-0",
              )}
            >
              {chapter.label}
            </span>
            <span
              className={cn(
                "h-2 w-2 rounded-full border transition-all duration-300",
                isActive
                  ? "scale-125 border-[var(--world-accent)] bg-[var(--world-accent)] shadow-[0_0_10px_var(--world-accent)]"
                  : isPast
                    ? "border-[var(--world-accent)]/50 bg-[var(--world-accent)]/30"
                    : "border-[var(--world-bone-dim)]/40 group-hover:border-[var(--world-bone)]",
              )}
            />
          </a>
        );
      })}
    </nav>
  );
}
