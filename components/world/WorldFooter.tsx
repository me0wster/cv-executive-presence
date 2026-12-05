"use client";

import {
  ArrowUpIcon,
  GitHubIcon,
  LinkedInIcon,
  MailIcon,
} from "@/components/world/ui/icons";
import { personInfo } from "@/lib/data/person";

interface WorldFooterProps {
  onNavigate: (index: number) => void;
}

export function WorldFooter({ onNavigate }: WorldFooterProps) {
  const name = `${personInfo.firstName} ${personInfo.lastName}`;
  const socials = [
    { label: "Email", href: `mailto:${personInfo.email}`, Icon: MailIcon },
    { label: "LinkedIn", href: personInfo.linkedIn, Icon: LinkedInIcon },
    { label: "GitHub", href: personInfo.github, Icon: GitHubIcon },
  ].filter((link): link is typeof link & { href: string } => Boolean(link.href));

  return (
    <footer className="world-footer relative z-10 px-4 pb-8 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 border-t border-[var(--world-line)] pt-6 sm:flex-row">
        <p className="text-xs tracking-[0.16em] text-[var(--world-bone-dim)]">
          © {new Date().getFullYear()} {name}
        </p>

        <div className="flex items-center gap-2">
          {socials.map(({ label, href, Icon }) => {
            const external = !href.startsWith("mailto");
            return (
              <a
                key={label}
                href={href}
                target={external ? "_blank" : undefined}
                rel={external ? "noopener noreferrer" : undefined}
                aria-label={external ? `${label} (opens in a new tab)` : label}
                className="world-focus flex h-10 w-10 items-center justify-center rounded-full text-[var(--world-bone-dim)] transition-colors hover:bg-white/60 hover:text-[var(--world-accent)]"
              >
                <Icon className="h-4 w-4" />
              </a>
            );
          })}
          <span className="mx-2 h-5 w-px bg-[var(--world-line)]" aria-hidden="true" />
          <button
            type="button"
            onClick={() => onNavigate(0)}
            className="world-focus group flex h-10 items-center gap-2 rounded-full px-3 text-[11px] uppercase tracking-[0.2em] text-[var(--world-bone-dim)] transition-colors hover:text-[var(--world-bone)]"
          >
            Back to top
            <ArrowUpIcon className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5" />
          </button>
        </div>
      </div>
    </footer>
  );
}
