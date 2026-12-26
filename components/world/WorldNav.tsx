import { ThemeSwitcher } from "@/components/world/ThemeSwitcher";
import {
  CloseIcon,
  DocumentIcon,
  EyeIcon,
  MenuIcon,
} from "@/components/world/ui/icons";
import { personInfo } from "@/lib/data/person";
import { cn, isPlainClick } from "@/lib/utils";
import { worldChapters as chapters } from "@/lib/world/chapters";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from "react";

interface WorldNavProps {
  /** The reading progress bar, scaled as the page scrolls. */
  progressRef: RefObject<HTMLDivElement | null>;
  activeChapter: number;
  onNavigate: (id: string) => void;
  /** True while the panels are hidden to show the city. */
  cityView: boolean;
  /** Omitted when there is no city to show (reduced motion). */
  onCityViewChange?: (cityView: boolean) => void;
}

export function WorldNav({
  progressRef,
  activeChapter,
  onNavigate,
  cityView,
  onCityViewChange,
}: WorldNavProps) {
  const [isStuck, setIsStuck] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [themeOpen, setThemeOpen] = useState(false);
  // Only one header popover open at a time.
  const onThemeOpenChange = useCallback((open: boolean) => {
    setThemeOpen(open);
    if (open) setMenuOpen(false);
  }, []);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const headerRef = useRef<HTMLElement>(null);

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
    // Tapping or tabbing outside the header closes the menu too.
    const onOutside = (event: Event) => {
      if (!headerRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    window.addEventListener("pointerdown", onOutside);
    window.addEventListener("focusin", onOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointerdown", onOutside);
      window.removeEventListener("focusin", onOutside);
    };
  }, [menuOpen]);

  // Escape brings the panels back, unless it is closing a header popover.
  useEffect(() => {
    if (!cityView || menuOpen || themeOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCityViewChange?.(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cityView, menuOpen, themeOpen, onCityViewChange]);

  const go = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    setMenuOpen(false);
    onNavigate(id);
  };

  return (
    <header
      ref={headerRef}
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
                    : isActive || !isStuck
                      ? "text-[var(--world-bone)]"
                      : "text-[var(--world-bone-dim)] hover:text-[var(--world-bone)]",
                )}
              >
                {chapter.label}
                {isActive && !isContact ? (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-2 left-0 h-px w-full bg-[var(--world-accent)]"
                  />
                ) : null}
              </a>
            );
          })}
        </nav>

        {onCityViewChange ? (
          <button
            type="button"
            title={cityView ? "Show CV" : "View city"}
            onClick={() => {
              setMenuOpen(false);
              onCityViewChange(!cityView);
            }}
            className={cn(
              "world-focus ml-auto flex h-11 min-w-11 items-center justify-center gap-2 rounded-full border text-[11px] uppercase tracking-[0.2em] transition-colors md:px-4 lg:ml-0 lg:px-0 xl:px-4",
              cityView
                ? "border-[var(--world-accent)] bg-[var(--world-accent)] text-[var(--world-accent-fg)]"
                : "border-[var(--world-line)] bg-white/60 text-[var(--world-bone)] hover:border-[var(--world-accent)]",
            )}
          >
            {cityView ? (
              <DocumentIcon className="h-4 w-4" />
            ) : (
              <EyeIcon className="h-4 w-4" />
            )}
            <span className="sr-only whitespace-nowrap md:not-sr-only lg:sr-only xl:not-sr-only">
              {cityView ? "Show CV" : "View city"}
            </span>
          </button>
        ) : null}

        <ThemeSwitcher
          open={themeOpen}
          onOpenChange={onThemeOpenChange}
          className={onCityViewChange ? "-ml-3" : "ml-auto lg:ml-0"}
        />

        <button
          ref={menuButtonRef}
          type="button"
          className="world-focus -ml-3 flex h-11 items-center gap-2 rounded-full border border-[var(--world-line)] bg-white/60 pl-4 pr-3 max-[359px]:px-3.5 text-[11px] uppercase tracking-[0.2em] text-[var(--world-bone)] lg:hidden"
          aria-expanded={menuOpen}
          aria-controls="world-mobile-menu"
          onClick={() => {
            setThemeOpen(false);
            setMenuOpen((open) => !open);
          }}
        >
          {/* The visible word is the current section, so say what the button is. */}
          <span className="sr-only">{menuOpen ? "" : "Menu, "}</span>
          <span className="max-[359px]:sr-only">{menuOpen ? "Close" : chapters[activeChapter].label}</span>
          {menuOpen ? <span className="sr-only"> menu</span> : null}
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

      <div ref={progressRef} className="world-progress" aria-hidden="true" />
    </header>
  );
}
