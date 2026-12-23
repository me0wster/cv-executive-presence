import {
  ArrowUpIcon,
  GitHubIcon,
  LinkedInIcon,
  MailIcon,
} from "@/components/world/ui/icons";
import { personInfo } from "@/lib/data/person";
import { isPlainClick } from "@/lib/utils";

interface WorldFooterProps {
  year: string;
  onNavigate: (id: string) => void;
}

const MAP_CREDITS = [
  { label: "NYC Open Data", href: "https://opendata.cityofnewyork.us" },
  { label: "© OpenStreetMap contributors", href: "https://www.openstreetmap.org/copyright" },
  {
    label: "aerial photos by NYC OTI (CC BY 4.0, adapted)",
    href: "https://data.cityofnewyork.us/d/xuek-2su9",
  },
  { label: "USDA/USGS NAIP", href: "https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip" },
];

/** The ways to get in touch, listed in the contact panel and here. */
export const contactLinks = [
  { label: "Email", href: `mailto:${personInfo.email}`, value: personInfo.email, Icon: MailIcon },
  { label: "LinkedIn", href: personInfo.linkedIn, value: "Connect on LinkedIn", Icon: LinkedInIcon },
  { label: "GitHub", href: personInfo.github, value: "View on GitHub", Icon: GitHubIcon },
];

/** Also shown on its own while the panels, footer included, are hidden. */
export function MapCredits() {
  return (
    <>
      City data:{" "}
      {MAP_CREDITS.map(({ label, href }, i) => (
        <span key={href}>
          {i > 0 && ", "}
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="world-focus rounded-sm underline decoration-[var(--world-line)] underline-offset-2 transition-colors hover:text-[var(--world-accent)]"
          >
            {label}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </span>
      ))}
    </>
  );
}

export function WorldFooter({ year, onNavigate }: WorldFooterProps) {
  const name = `${personInfo.firstName} ${personInfo.lastName}`;

  return (
    <footer className="world-footer relative z-10 px-4 pb-8 sm:px-6 lg:px-8">
      <div className="world-scrim mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-5 py-4 sm:flex-row sm:px-6">
        <div className="text-center text-xs text-[var(--world-bone-dim)] sm:text-left">
          <p className="tracking-[0.16em]">
            © {year} {name}
          </p>
          {/* Required by the licences of the data and photographs behind the 3D city. */}
          <p className="mt-1.5">
            <MapCredits />
          </p>
        </div>

        <div className="flex items-center gap-2">
          {contactLinks.map(({ label, href, Icon }) => {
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
          <a
            href="#hero"
            onClick={(event) => {
              if (!isPlainClick(event)) return;
              event.preventDefault();
              onNavigate("hero");
            }}
            className="world-focus group flex h-10 items-center gap-2 rounded-full px-3 text-[11px] uppercase tracking-[0.2em] text-[var(--world-bone-dim)] transition-colors hover:text-[var(--world-bone)]"
          >
            Back to top
            <ArrowUpIcon className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5" />
          </a>
        </div>
      </div>
    </footer>
  );
}
