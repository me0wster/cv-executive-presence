import type { MouseEvent } from "react";

interface EditorialChipProps {
  num: string;
  label: string;
  title: string;
  href: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
}

export function EditorialChip({
  num,
  label,
  title,
  href,
  onClick,
}: EditorialChipProps) {
  return (
    <a href={href} onClick={onClick} className="world-chip world-focus group">
      <span className="world-num transition-colors group-hover:text-[var(--world-accent)]">
        {num}
      </span>
      <span>
        <b className="transition-colors group-hover:text-[var(--world-bone)]">
          {label}
        </b>
        <span className="world-chip-title transition-colors group-hover:text-[var(--world-bone)]">
          {title}
        </span>
      </span>
    </a>
  );
}
