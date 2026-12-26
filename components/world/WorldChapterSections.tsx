"use client";

import { DropCap } from "@/components/ui/drop-cap";
import { EditorialChip } from "@/components/world/ui/EditorialChip";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  AwardIcon,
  CheckIcon,
  CopyIcon,
  GitHubIcon,
  LinkedInIcon,
  MailIcon,
} from "@/components/world/ui/icons";
import { WorldContentSurface } from "@/components/world/ui/WorldContentSurface";
import { experienceEntries } from "@/lib/data/experience";
import { aboutContent, personInfo } from "@/lib/data/person";
import { getFeaturedProjects } from "@/lib/data/projects";
import { skillCategories } from "@/lib/data/skills";
import type { ExperienceEntry, Skill } from "@/lib/types";
import { cn, isPlainClick } from "@/lib/utils";
import { worldChapters } from "@/lib/world/chapters";
import type { WorldChapter } from "@/lib/world/types";
import Image from "next/image";
import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

interface WorldChapterSectionsProps {
  /** e.g. "Dec 2026"; the end date used for the current role. */
  currentMonth: string;
  reducedMotion: boolean;
  onNavigate: (id: string) => void;
}

function chapterMeta(chapters: WorldChapter[], id: string) {
  return chapters.find((chapter) => chapter.id === id)!;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const MONTHS = [
  "jan", "feb", "mar", "apr", "may", "jun",
  "jul", "aug", "sep", "oct", "nov", "dec",
];

function parseMonthYear(value?: string): Date | null {
  if (!value) return null;
  const [month, year] = value.trim().split(/\s+/);
  const monthIndex = MONTHS.indexOf(month?.slice(0, 3).toLowerCase() ?? "");
  const yearNumber = Number(year);
  if (monthIndex < 0 || !Number.isFinite(yearNumber)) return null;
  return new Date(yearNumber, monthIndex, 1);
}

function formatDuration(
  entry: ExperienceEntry,
  currentMonth: string,
): string | null {
  const start = parseMonthYear(entry.startDate);
  const end = parseMonthYear(entry.endDate ?? currentMonth);
  if (!start || !end) return null;
  // Inclusive of the starting month, as is conventional on CVs.
  const months =
    (end.getFullYear() - start.getFullYear()) * 12 +
    (end.getMonth() - start.getMonth()) +
    1;
  if (months <= 0) return null;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [
    years ? `${years} yr${years > 1 ? "s" : ""}` : "",
    rest ? `${rest} mo${rest > 1 ? "s" : ""}` : "",
  ].filter(Boolean);
  return parts.join(" ");
}

// Emphasise quantified outcomes ("90%", "$100K", "2x", "$1000/month") so
// impact is scannable without rewriting the copy.
const METRIC_PATTERN = /(\$\d[\d,]*K?\+?(?:\/month)?|\d+%|\b\d+x\b)/g;

function emphasiseMetrics(text: string): ReactNode {
  const parts = text.split(METRIC_PATTERN);
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <strong key={index} className="font-semibold text-[var(--world-bone)]">
        {part}
      </strong>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}

const proficiencyStyles: Record<NonNullable<Skill["proficiency"]>, string> = {
  expert:
    "border-accent-cta/70 text-accent-cta font-semibold",
  proficient: "border-[var(--world-line)] bg-white/55 text-foreground font-medium",
  familiar:
    "border-dashed border-[var(--world-line)] bg-transparent text-muted-foreground",
};

const proficiencyLegend: {
  key: NonNullable<Skill["proficiency"]>;
  label: string;
}[] = [
  { key: "expert", label: "Expert" },
  { key: "proficient", label: "Proficient" },
  { key: "familiar", label: "Familiar" },
];

/* -------------------------------------------------------------------------- */
/* Shared pieces                                                              */
/* -------------------------------------------------------------------------- */

function SectionHeader({
  id,
  eyebrow,
  title,
  align = "left",
  className,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  align?: "left" | "center";
  className?: string;
  children?: ReactNode;
}) {
  return (
    <header
      className={cn(
        "mb-10 sm:mb-12",
        align === "center" && "text-center",
        className,
      )}
    >
      <p
        className={cn(
          "world-eyebrow mb-4",
          align === "center" && "justify-center",
        )}
      >
        <span className="world-eyebrow-dot" aria-hidden="true" />
        {eyebrow}
      </p>
      <h2 id={`${id}-title`} className="section-heading text-balance">
        {title}
      </h2>
      {children}
    </header>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <li className="rounded-full border border-[var(--world-line-soft)] bg-white/50 px-2.5 py-1 text-xs font-medium text-[var(--world-bone-dim)]">
      {children}
    </li>
  );
}

function CopyEmailButton({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    },
    [],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      window.location.href = `mailto:${email}`;
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      className="world-focus relative z-10 inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--world-line)] bg-[var(--world-raised)] px-3 text-xs font-medium text-[var(--world-bone-dim)] transition-colors hover:border-accent-cta/40 hover:text-[var(--world-accent)]"
    >
      {copied ? (
        <CheckIcon className="h-3.5 w-3.5" />
      ) : (
        <CopyIcon className="h-3.5 w-3.5" />
      )}
      <span aria-live="polite">{copied ? "Copied" : "Copy email"}</span>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Sections                                                                   */
/* -------------------------------------------------------------------------- */

export function WorldChapterSections({
  currentMonth,
  reducedMotion,
  onNavigate,
}: WorldChapterSectionsProps) {
  const chapters = worldChapters;
  const hero = chapterMeta(chapters, "hero");
  const about = chapterMeta(chapters, "about");
  const experience = chapterMeta(chapters, "experience");
  const skills = chapterMeta(chapters, "skills");
  const projects = chapterMeta(chapters, "projects");
  const contact = chapterMeta(chapters, "contact");
  const featuredProjects = getFeaturedProjects();
  const currentRole = experienceEntries.find((entry) => !entry.endDate);

  const orderedSkillCategories = [...skillCategories].sort(
    (a, b) => a.order - b.order,
  );

  const [currentSkillIndex, setCurrentSkillIndex] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);

  useEffect(() => {
    if (reducedMotion) return;
    let swap: ReturnType<typeof setTimeout> | undefined;
    const interval = setInterval(() => {
      setIsAnimating(true);
      swap = setTimeout(() => {
        setCurrentSkillIndex(
          (prev) => (prev + 1) % personInfo.animatedSkills.length,
        );
        setIsAnimating(false);
      }, 300);
    }, 3000);
    return () => {
      clearInterval(interval);
      if (swap) clearTimeout(swap);
      // Cleared mid-swap, the word would otherwise stay faded out.
      setIsAnimating(false);
    };
  }, [reducedMotion]);

  const go = (id: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    onNavigate(id);
  };

  const contactLinks = [
    {
      label: "Email",
      href: `mailto:${personInfo.email}`,
      value: personInfo.email,
      Icon: MailIcon,
    },
    {
      label: "LinkedIn",
      href: personInfo.linkedIn,
      value: "Connect on LinkedIn",
      Icon: LinkedInIcon,
    },
    {
      label: "GitHub",
      href: personInfo.github,
      value: "View on GitHub",
      Icon: GitHubIcon,
    },
  ].filter((link): link is typeof link & { href: string } => Boolean(link.href));

  return (
    <>
      {/* ------------------------------------------------------------ Hero */}
      <section
        id="hero"
        data-cam
        tabIndex={-1}
        aria-labelledby="hero-title"
        style={{ minHeight: `${hero.scrollWeight * 100}svh` }}
        className="world-sec relative flex flex-col justify-between overflow-hidden px-4 sm:px-6 lg:px-8"
      >
        <div className="relative z-10 mx-auto w-full max-w-7xl pt-[calc(var(--world-nav-h)+1.5rem)] lg:pt-[calc(var(--world-nav-h)+3rem)]">
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-16">
            <WorldContentSurface tone="bold" className="order-2 p-7 sm:p-10 lg:order-1 lg:p-12">
              {currentRole ? (
                <p className="world-eyebrow mb-6">
                  <span className="world-eyebrow-dot" aria-hidden="true" />
                  <span>
                    Currently · {currentRole.company}
                  </span>
                </p>
              ) : null}

              <h1
                id="hero-title"
                className="mb-7 font-serif text-[clamp(2.75rem,7vw,5.75rem)] font-normal uppercase leading-[0.95] tracking-tight text-foreground"
              >
                <span className="block">{personInfo.firstName}</span>
                <span className="block">{personInfo.lastName}</span>
              </h1>

              <div className="mb-7 h-px w-full bg-[var(--world-line)]" />

              <p className="mb-5 font-serif text-3xl italic text-foreground sm:text-4xl lg:text-[2.75rem] lg:leading-tight">
                {personInfo.title}
              </p>

              <p className="mb-4 max-w-[38ch] text-lg leading-relaxed text-muted-foreground sm:text-xl">
                {hero.copy.body}
              </p>

              <p className="mb-9 text-lg text-muted-foreground sm:text-xl">
                Specializing in{" "}
                <span className="sr-only">
                  {personInfo.animatedSkills.join(", ")}
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-block font-medium text-accent-cta transition-all duration-300",
                    isAnimating
                      ? "translate-y-1 opacity-0"
                      : "translate-y-0 opacity-100",
                  )}
                >
                  {personInfo.animatedSkills[currentSkillIndex]}
                </span>
              </p>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                <a
                  href="#contact"
                  onClick={go("contact")}
                  className="btn-primary world-focus group inline-flex items-center gap-2"
                >
                  Get in Touch
                  <ArrowRightIcon className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </a>
                <a
                  href="#experience"
                  onClick={go("experience")}
                  className="world-link world-focus text-sm font-medium"
                >
                  View experience
                </a>
              </div>
            </WorldContentSurface>

            <figure className="order-1 flex justify-center lg:order-2 lg:justify-end">
              <div className="relative">
                <div className="world-portrait relative h-72 w-56 overflow-hidden bg-muted sm:h-96 sm:w-80 lg:h-[480px] lg:w-96">
                  {personInfo.photo ? (
                    <>
                      <Image
                        src={personInfo.photo.src}
                        alt={personInfo.photo.alt}
                        fill
                        sizes="(min-width: 1024px) 384px, (min-width: 640px) 320px, 224px"
                        className="object-cover"
                        priority
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-[0.14] mix-blend-multiply"
                        style={{
                          backgroundImage:
                            "radial-gradient(circle, black 15%, transparent 35%)",
                          backgroundSize: "4px 4px",
                        }}
                      />
                    </>
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-muted">
                      <span className="font-serif text-6xl text-muted-foreground">
                        {personInfo.monogram}
                      </span>
                    </div>
                  )}
                </div>
                <div
                  aria-hidden="true"
                  className="absolute -bottom-4 -right-4 -z-10 h-full w-full border border-accent-cta/20"
                />
                <figcaption className="world-scrim ml-auto mt-7 w-fit px-3 py-1.5 text-right font-serif text-sm italic text-[var(--world-muted)]">
                  {aboutContent.tagline}
                </figcaption>
              </div>
            </figure>
          </div>
        </div>

        <nav
          aria-label="Chapters"
          className="world-scrim relative z-10 mx-auto mb-8 mt-10 hidden w-full max-w-7xl px-6 pb-5 pt-4 sm:block sm:mt-12"
        >
          <div className="mb-4 flex items-center justify-end gap-3">
            <span className="text-[9px] uppercase tracking-[0.3em] text-[var(--world-muted)]">
              Scroll to explore
            </span>
            <span className="world-scroll-cue" aria-hidden="true" />
          </div>
          <div className="world-chapters-grid border-t border-[var(--world-line)] pt-5">
            {chapters.slice(1).map((chapter, index) => (
              <EditorialChip
                key={chapter.id}
                num={String(index + 1).padStart(2, "0")}
                label={chapter.label}
                title={chapter.copy.title}
                href={`#${chapter.id}`}
                onClick={go(chapter.id)}
              />
            ))}
          </div>
        </nav>
      </section>

      {/* ----------------------------------------------------------- About */}
      <section
        id="about"
        data-cam
        tabIndex={-1}
        aria-labelledby="about-title"
        className="world-sec section-container relative z-10"
      >
        <WorldContentSurface className="p-6 sm:p-10 lg:p-12">
          <SectionHeader
            id="about"
            eyebrow={about.copy.eyebrow}
            title={about.copy.title}
            className="[&_h2]:max-w-[22ch] [&_h2]:text-[clamp(2rem,4.2vw,3.5rem)] [&_h2]:leading-[1.08]"
          />

          <div className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
            <div className="space-y-8">
              <p className="font-serif text-2xl leading-snug text-foreground sm:text-[1.75rem]">
                {aboutContent.subheadline}
              </p>

              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--world-line-soft)] bg-[var(--world-line-soft)]">
                {aboutContent.highlights.map((item) => (
                  <div key={item.label} className="bg-white/60 p-5">
                    <dt className="sr-only">{item.label}</dt>
                    <dd>
                      <span className="block font-serif text-3xl text-accent-cta sm:text-4xl">
                        {item.value}
                      </span>
                      {/* Already read out as the term above. */}
                      <span aria-hidden="true" className="mt-2 block text-xs leading-snug text-[var(--world-bone-dim)]">
                        {item.label}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="world-measure space-y-6 text-[1.0625rem] leading-[1.75] text-foreground/90">
              <DropCap>{aboutContent.paragraphs[0]}</DropCap>
              {aboutContent.paragraphs.slice(1).map((paragraph) => (
                <p key={paragraph.slice(0, 24)}>{paragraph}</p>
              ))}
            </div>
          </div>
        </WorldContentSurface>
      </section>

      {/* ------------------------------------------------------ Experience */}
      <section
        id="experience"
        data-cam
        tabIndex={-1}
        aria-labelledby="experience-title"
        className="world-sec section-container relative z-10"
      >
        <WorldContentSurface className="p-6 sm:p-10 lg:p-12">
          <SectionHeader
            id="experience"
            eyebrow={experience.copy.eyebrow}
            title={experience.copy.title}
          >
            <p className="mt-4 max-w-[60ch] text-lg text-muted-foreground">
              {experience.copy.body}
            </p>
          </SectionHeader>

          <ol className="space-y-12 sm:space-y-14">
            {experienceEntries.map((entry) => {
              const duration = formatDuration(entry, currentMonth);
              const isCurrent = !entry.endDate;
              return (
                <li
                  key={`${entry.company}-${entry.startDate}`}
                  className="grid gap-5 border-t border-[var(--world-line)] pt-8 first:border-t-0 first:pt-0 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12"
                >
                  <div className="lg:sticky lg:top-[calc(var(--world-nav-h)+1.5rem)] lg:self-start">
                    <p className="text-lg font-medium text-accent-cta">
                      {entry.company}
                    </p>
                    <p className="mt-1 text-sm tabular-nums text-[var(--world-bone-dim)]">
                      {entry.startDate} – {entry.endDate ?? "Present"}
                    </p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[var(--world-muted)]">
                      {duration ? <span>{duration}</span> : null}
                      {duration && entry.location ? (
                        <span aria-hidden="true">·</span>
                      ) : null}
                      {entry.location ? <span>{entry.location}</span> : null}
                    </p>
                    {isCurrent ? (
                      <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-accent-cta/30 bg-accent-cta/[0.06] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.18em] text-accent-cta">
                        <span className="h-1.5 w-1.5 rounded-full bg-accent-cta" />
                        Current
                      </span>
                    ) : null}
                  </div>

                  <article className="world-measure">
                    <h3 className="font-serif text-2xl leading-tight text-foreground sm:text-[1.75rem]">
                      {entry.title}
                    </h3>
                    {entry.description ? (
                      <p className="mt-3 text-[1.0625rem] leading-relaxed text-foreground/80">
                        {entry.description}
                      </p>
                    ) : null}

                    <ul className="mt-5 space-y-3">
                      {entry.accomplishments.map((accomplishment) => (
                        <li
                          key={accomplishment.slice(0, 32)}
                          className="relative pl-5 leading-relaxed text-foreground/85"
                        >
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-[0.7em] h-px w-2.5 bg-accent-cta"
                          />
                          {emphasiseMetrics(accomplishment)}
                        </li>
                      ))}
                    </ul>

                    {entry.technologies?.length ? (
                      <ul
                        className="mt-6 flex flex-wrap gap-2"
                        aria-label={`Technologies used at ${entry.company}`}
                      >
                        {entry.technologies.map((tech) => (
                          <Tag key={tech}>{tech}</Tag>
                        ))}
                      </ul>
                    ) : null}
                  </article>
                </li>
              );
            })}
          </ol>
        </WorldContentSurface>
      </section>

      {/* ---------------------------------------------------------- Skills */}
      <section
        id="skills"
        data-cam
        tabIndex={-1}
        aria-labelledby="skills-title"
        className="world-sec section-container relative z-10"
      >
        <WorldContentSurface className="p-6 sm:p-10 lg:p-12">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <SectionHeader
              id="skills"
              eyebrow={skills.copy.eyebrow}
              title={skills.copy.title}
              className="mb-0 sm:mb-0"
            />
            <ul
              className="flex flex-wrap items-center gap-2 text-xs sm:pb-4"
              aria-label="Proficiency key"
            >
              {proficiencyLegend.map(({ key, label }) => (
                <li
                  key={key}
                  className={cn(
                    "rounded-full border px-2.5 py-1",
                    proficiencyStyles[key],
                  )}
                >
                  {label}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-10 grid gap-x-10 gap-y-10 sm:mt-12 md:grid-cols-2 lg:grid-cols-3">
            {orderedSkillCategories.map((category) => {
              const isCertifications = category.id === "certifications";
              return (
                <div key={category.id}>
                  <h3 className="mb-4 border-b border-[var(--world-line)] pb-3 font-serif text-xl text-foreground">
                    {category.name}
                  </h3>
                  {isCertifications ? (
                    <ul className="space-y-3">
                      {category.skills.map((cert) => (
                        <li
                          key={cert.name}
                          className="flex items-start gap-3 text-sm leading-snug text-foreground/90"
                        >
                          <AwardIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent-cta" />
                          <span>{cert.name}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <ul className="flex flex-wrap gap-2">
                      {category.skills.map((skill) => {
                        const level = skill.proficiency ?? "familiar";
                        return (
                          <li
                            key={skill.name}
                            className={cn(
                              "rounded-full border px-3 py-1.5 text-sm",
                              proficiencyStyles[level],
                            )}
                          >
                            {skill.name}
                            <span className="sr-only"> ({level})</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </WorldContentSurface>
      </section>

      {/* -------------------------------------------------------- Projects */}
      <section
        id="projects"
        data-cam
        tabIndex={-1}
        aria-labelledby="projects-title"
        className="world-sec section-container relative z-10"
      >
        <WorldContentSurface className="p-6 sm:p-10 lg:p-12">
          <SectionHeader
            id="projects"
            eyebrow={projects.copy.eyebrow}
            title={projects.copy.title}
          >
            <p className="mt-4 max-w-[60ch] text-lg text-muted-foreground">
              {projects.copy.body}
            </p>
          </SectionHeader>

          <ul className="grid gap-5 md:grid-cols-2">
            {featuredProjects.map((project, index) => {
              const links = [
                project.url ? { label: "Live site", href: project.url } : null,
                project.sourceUrl
                  ? {
                      label:
                        project.sourceType === "gitlab"
                          ? "Source on GitLab"
                          : "Source on GitHub",
                      href: project.sourceUrl,
                    }
                  : null,
              ].filter((link): link is { label: string; href: string } =>
                Boolean(link),
              );

              return (
                <li key={project.id}>
                  <article className="world-card group flex h-full flex-col p-6 sm:p-7">
                    <div className="mb-4 flex items-baseline justify-between gap-4">
                      <h3 className="font-serif text-2xl leading-tight text-foreground">
                        {project.title}
                      </h3>
                      <span
                        aria-hidden="true"
                        className="font-serif text-sm italic text-[var(--world-muted)]"
                      >
                        {String(index + 1).padStart(2, "0")}
                      </span>
                    </div>
                    <p className="mb-6 grow leading-relaxed text-muted-foreground">
                      {project.description}
                    </p>
                    <ul
                      className="flex flex-wrap gap-2"
                      aria-label={`Technologies used in ${project.title}`}
                    >
                      {project.technologies.map((tech) => (
                        <Tag key={tech}>{tech}</Tag>
                      ))}
                    </ul>
                    {links.length ? (
                      <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-[var(--world-line-soft)] pt-4">
                        {links.map((link) => (
                          <a
                            key={link.href}
                            href={link.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="world-link world-focus group/link inline-flex items-center gap-1.5 text-sm font-medium"
                          >
                            {link.label}
                            <ArrowUpRightIcon className="h-3.5 w-3.5 transition-transform group-hover/link:-translate-y-0.5 group-hover/link:translate-x-0.5" />
                            <span className="sr-only">(opens in a new tab)</span>
                          </a>
                        ))}
                      </div>
                    ) : null}
                  </article>
                </li>
              );
            })}
          </ul>
        </WorldContentSurface>
      </section>

      {/* --------------------------------------------------------- Contact */}
      <section
        id="contact"
        data-cam
        tabIndex={-1}
        aria-labelledby="contact-title"
        className="world-sec section-container relative z-10"
      >
        <WorldContentSurface tone="bold" className="p-6 sm:p-10 lg:p-14">
          <SectionHeader
            id="contact"
            eyebrow={contact.copy.eyebrow}
            title={contact.copy.title}
            align="center"
          >
            <p className="mx-auto mt-5 max-w-[34ch] text-xl leading-relaxed text-foreground/80 sm:text-2xl">
              {contact.copy.body}
            </p>
          </SectionHeader>

          <ul className="mx-auto grid max-w-4xl gap-4 sm:grid-cols-3 sm:gap-5">
            {contactLinks.map(({ label, href, value, Icon }) => {
              const isEmail = href.startsWith("mailto");
              return (
                <li key={label}>
                  <div className="world-card group relative flex h-full flex-wrap items-center gap-x-4 gap-y-3 p-5 sm:flex-col sm:flex-nowrap sm:p-6 sm:text-center">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--world-line)] bg-[var(--world-raised)] text-[var(--world-bone)] transition-colors group-hover:border-accent-cta/40 group-hover:text-[var(--world-accent)]">
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <div className="min-w-0 flex-1 sm:flex-none">
                      <a
                        href={href}
                        target={isEmail ? undefined : "_blank"}
                        rel={isEmail ? undefined : "noopener noreferrer"}
                        className="world-focus world-stretched-link font-serif text-xl text-foreground"
                      >
                        {label}
                        {isEmail ? null : (
                          <span className="sr-only"> (opens in a new tab)</span>
                        )}
                      </a>
                      <span
                        className={cn(
                          "mt-1 block text-sm text-muted-foreground transition-colors group-hover:text-foreground sm:mt-2",
                          // Only the address has to break anywhere.
                          isEmail && "break-all",
                        )}
                      >
                        {value}
                      </span>
                    </div>
                    {isEmail ? (
                      <div className="ml-15 basis-full sm:ml-0 sm:basis-auto">
                        <CopyEmailButton email={personInfo.email} />
                      </div>
                    ) : (
                      <ArrowUpRightIcon
                        aria-hidden="true"
                        className="h-4 w-4 text-[var(--world-muted)] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[var(--world-accent)] sm:hidden"
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </WorldContentSurface>
      </section>
    </>
  );
}
