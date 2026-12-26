"use client";

import { CheckIcon } from "@/components/world/ui/icons";
import { getTheme, themes, type ThemeId } from "@/lib/theme/themes";
import { useTheme } from "@/lib/theme/use-theme";
import { cn } from "@/lib/utils";
import { useEffect, useId, useRef } from "react";

function gradient(stops: readonly string[], angle = 90) {
  return `linear-gradient(${angle}deg, ${stops.join(", ")})`;
}

interface ThemeSwitcherProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  className?: string;
}

export function ThemeSwitcher({
  open,
  onOpenChange,
  className,
}: ThemeSwitcherProps) {
  const [theme, setTheme] = useTheme();
  const current = getTheme(theme);
  const panelId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Focus the selected option when the panel opens.
  useEffect(() => {
    if (!open) return;
    const checked = panelRef.current?.querySelector<HTMLInputElement>(
      "input:checked",
    );
    checked?.focus();
  }, [open]);

  // Close on Escape, or when a tap or focus lands outside.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChange(false);
        buttonRef.current?.focus();
      }
    };
    const onOutside = (event: Event) => {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onOutside);
    window.addEventListener("focusin", onOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onOutside);
      window.removeEventListener("focusin", onOutside);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={wrapperRef} className={cn("relative", className)}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Colour theme: ${current.name}. Change theme`}
        title="Change colour theme"
        onClick={() => onOpenChange(!open)}
        className="world-focus flex h-11 w-11 items-center justify-center rounded-full border border-[var(--world-line)] bg-white/60 transition-colors hover:border-[var(--world-accent)]"
      >
        <span
          aria-hidden="true"
          className="h-5 w-5 rounded-full ring-1 ring-black/10"
          style={{ background: gradient(current.stops, 135) }}
        />
      </button>

      <div
        ref={panelRef}
        id={panelId}
        role="dialog"
        aria-label="Colour theme"
        hidden={!open}
        className="world-theme-panel fixed inset-x-[var(--world-pad)] top-[calc(var(--world-nav-h)-0.5rem)] p-2 sm:left-auto sm:w-80 lg:absolute lg:right-0 lg:top-full lg:mt-3"
      >
        <fieldset>
          <legend className="px-3 pb-2 pt-2 text-[10px] font-medium uppercase tracking-[0.22em] text-[var(--world-muted)]">
            Colour theme
          </legend>
          <div className="space-y-1">
            {themes.map((option) => (
              <ThemeOption
                key={option.id}
                id={option.id}
                name={option.name}
                category={option.category}
                stops={option.stops}
                checked={option.id === theme}
                onSelect={setTheme}
                groupName={`${panelId}-theme`}
              />
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}

interface ThemeOptionProps {
  id: ThemeId;
  name: string;
  category: string;
  stops: readonly string[];
  checked: boolean;
  groupName: string;
  onSelect: (id: ThemeId) => void;
}

function ThemeOption({
  id,
  name,
  category,
  stops,
  checked,
  groupName,
  onSelect,
}: ThemeOptionProps) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-[var(--world-accent)]",
        checked
          ? "bg-white/80 shadow-[inset_0_0_0_1px_var(--world-line)]"
          : "hover:bg-white/50",
      )}
    >
      <input
        type="radio"
        name={groupName}
        value={id}
        checked={checked}
        onChange={() => onSelect(id)}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className="h-8 w-14 shrink-0 rounded-md ring-1 ring-black/10"
        style={{ background: gradient(stops) }}
      />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-[var(--world-bone)]">
          {name}
        </span>
        <span className="block text-[10px] uppercase tracking-[0.18em] text-[var(--world-muted)]">
          {category}
        </span>
      </span>
      <CheckIcon
        aria-hidden="true"
        className={cn(
          "h-4 w-4 shrink-0 text-[var(--world-accent)] transition-opacity",
          checked ? "opacity-100" : "opacity-0",
        )}
      />
    </label>
  );
}
