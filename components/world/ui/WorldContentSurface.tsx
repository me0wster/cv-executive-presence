import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface WorldContentSurfaceProps {
  children: ReactNode;
  className?: string;
  /**
   * `glass` (default) is the frosted panel; `bold` is the deep accent
   * gradient with light text, used to bookend the page (hero and contact).
   */
  tone?: "glass" | "bold";
}

export function WorldContentSurface({
  children,
  className,
  tone = "glass",
}: WorldContentSurfaceProps) {
  return (
    <div
      className={cn(
        "world-content-surface",
        tone === "bold" && "world-content-surface--bold",
        className,
      )}
    >
      {children}
    </div>
  );
}
