"use client";

import { ThemeSwitcher } from "@/components/world/ThemeSwitcher";
import { CloseIcon, MenuIcon } from "@/components/world/ui/icons";
import { personInfo } from "@/lib/data/person";
import { cn } from "@/lib/utils";
import { worldConfig } from "@/lib/world/world-config";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";

interface WorldNavProps {
  activeChapter: number;
  onNavigate: (id: string) => void;
}

export function WorldNav({ activeChapter, onNavigate }: WorldNavProps) {
  const chapters = worldConfig.chapters;
  const [isStuck, setIsStuck] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  // Only one header popover open at a time.
  const onThemeOpenChange = useCallback((open: boolean) => {
    setThemeOpen(open);
    if (open) setMenuOpen(false);
  }, []);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => setIsStuck(window.scrollY > 40);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    const onResize = () => {
      if (window.matchMedia("(min-width: 1024px)").matches) setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [menuOpen]);

  const go = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    setMenuOpen(false);
    onNavigate(id);
  };

  return (
    <header
      className={cn(
        "world-nav fixed inset-x-0 top-0 z-50",
        (isStuck || menuOpen) && "world-nav-stuck",
      )}
    >
      <div className="flex h-[var(--world-nav-h)] items-center gap-6 px-[var(--world-pad)]">
        <a
          href="#hero"
          onClick={go("hero")}
          className="world-focus flex min-h-[44px] items-center gap-3 rounded-sm text-left"
          aria-label={`${personInfo.firstName} ${personInfo.lastName}, back to top`}
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-sm border border-[var(--world-line)] font-serif text-sm italic text-[var(--world-bone)]">
            {personInfo.monogram}
          </span>
          <span className="hidden text-xs font-semibold tracking-[0.26em] text-[var(--world-bone)] sm:inline">
            {`${personInfo.firstName} ${personInfo.lastName}`.toUpperCase()}
          </span>
        </a>

        <nav
          className="ml-auto hidden items-center gap-7 lg:flex"
          aria-label="Primary"
        >
          {chapters.slice(1).map((chapter, index) => {
            const isActive = activeChapter === index + 1;
            const isContact = chapter.id === "contact";
            return (
              <a
                key={chapter.id}
                href={`#${chapter.id}`}
                onClick={go(chapter.id)}
                aria-current={isActive ? "location" : undefined}
                className={cn(
                  "world-focus relative flex min-h-[44px] items-center rounded-sm text-[11px] uppercase tracking-[0.2em] transition-colors",
                  isContact
                    ? "world-nav-cta"
                    : isActive
                      ? "text-[var(--world-bone)]"
                      : "text-[var(--world-bone-dim)] hover:text-[var(--world-bone)]",
                )}
              >
                {chapter.label}
                {isActive && !isContact ? (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2 left-0 h-px w-full bg-[var(--world-brass)]"
                  />
                ) : null}
              </a>
            );
          })}
        </nav>

        <ThemeSwitcher
          open={themeOpen}
          onOpenChange={onThemeOpenChange}
          className="ml-auto lg:ml-0"
        />

        <button
          ref={menuButtonRef}
          type="button"
          className="world-focus -ml-3 flex h-11 items-center gap-2 rounded-full border border-[var(--world-line)] bg-white/60 pl-4 pr-3 text-[11px] uppercase tracking-[0.2em] text-[var(--world-bone)] lg:hidden"
          aria-expanded={menuOpen}
          aria-controls="world-mobile-menu"
          onClick={() => {
            setThemeOpen(false);
            setMenuOpen((open) => !open);
          }}
        >
          <span>{menuOpen ? "Close" : chapters[activeChapter]?.label ?? "Menu"}</span>
          {menuOpen ? (
            <CloseIcon className="h-4 w-4" />
          ) : (
            <MenuIcon className="h-4 w-4" />
          )}
        </button>
      </div>

      <div
        id="world-mobile-menu"
        hidden={!menuOpen}
        className="world-mobile-menu border-t border-[var(--world-line-soft)] px-[var(--world-pad)] pb-6 pt-2 lg:hidden"
      >
        <nav aria-label="Sections">
          <ol>
            {chapters.map((chapter, index) => {
              const isActive = activeChapter === index;
              return (
                <li key={chapter.id}>
                  <a
                    href={`#${chapter.id}`}
                    onClick={go(chapter.id)}
                    aria-current={isActive ? "location" : undefined}
                    className={cn(
                      "world-focus flex min-h-[52px] items-baseline gap-4 border-b border-[var(--world-line-soft)] py-3",
                      isActive
                        ? "text-[var(--world-accent)]"
                        : "text-[var(--world-bone)]",
                    )}
                  >
                    <span className="w-6 text-[11px] tabular-nums tracking-[0.1em] text-[var(--world-muted)]">
                      {String(index).padStart(2, "0")}
                    </span>
                    <span className="font-serif text-2xl italic">
                      {chapter.label}
                    </span>
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      <div className="world-progress" aria-hidden="true" />
    </header>
  );
}
