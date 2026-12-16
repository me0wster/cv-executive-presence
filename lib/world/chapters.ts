import { aboutContent, personInfo } from "@/lib/data/person";
import { sections } from "@/lib/data/sections";
import type { WorldChapter } from "@/lib/world/types";

function sectionTitle(id: string) {
  return sections.find((s) => s.id === id)?.title ?? id;
}

export const worldChapters: WorldChapter[] = [
  {
    id: "hero",
    label: "Intro",
    scrollWeight: 1,
    copy: {
      eyebrow: "Executive Presence",
      title: `${personInfo.firstName} ${personInfo.lastName}`,
      body: personInfo.tagline,
    },
    camera: {
      position: [1.5, 5.5, 34],
      target: [0, 4.8, 0],
      fov: 42,
      mobile: {
        position: [1.5, 6.5, 38],
        target: [0, 5, 0],
        fov: 50,
      },
    },
    world: {
      fog: 0.013,
      key: 1.54,
      practicals: 0.2,
      particles: 0.12,
      windows: 0.12,
      grade: "warm",
    },
  },
  {
    id: "about",
    label: sectionTitle("about"),
    scrollWeight: 0.85,
    copy: {
      eyebrow: "Who I Am",
      title: aboutContent.headline,
      body: aboutContent.subheadline,
    },
    camera: {
      position: [0.6, 9, 8],
      target: [0, 3.5, -22],
      fov: 44,
      mobile: {
        position: [0.6, 10, 11],
        target: [0, 3.5, -22],
        fov: 50,
      },
    },
    world: {
      fog: 0.015,
      key: 1.47,
      practicals: 0.25,
      particles: 0.14,
      windows: 0.18,
      grade: "warm",
    },
  },
  {
    id: "experience",
    label: sectionTitle("experience"),
    scrollWeight: 1,
    copy: {
      eyebrow: "Career Journey",
      title: "Experience",
      body: "Leading DevOps and platform engineering across enterprise and product teams.",
    },
    camera: {
      position: [0, 8.5, -18],
      target: [0, 5, -52],
      fov: 44,
      mobile: {
        position: [0, 9.5, -15],
        target: [0, 5, -52],
        fov: 50,
      },
    },
    world: {
      fog: 0.015,
      key: 1.4,
      practicals: 0.3,
      particles: 0.16,
      windows: 0.28,
      grade: "neutral",
    },
  },
  {
    id: "skills",
    label: sectionTitle("skills"),
    scrollWeight: 0.9,
    copy: {
      eyebrow: "Expertise",
      title: "Skills",
      body: "Platform engineering, cloud architecture, and generative AI at scale.",
    },
    camera: {
      position: [0, 8, -42],
      target: [-1, 5, -76],
      fov: 46,
      mobile: {
        position: [0, 9, -39],
        target: [-1, 5, -76],
        fov: 52,
      },
    },
    world: {
      fog: 0.014,
      key: 1.37,
      practicals: 0.35,
      particles: 0.15,
      windows: 0.4,
      grade: "warm",
    },
  },
  {
    id: "projects",
    label: sectionTitle("projects"),
    scrollWeight: 0.9,
    copy: {
      eyebrow: "Selected Work",
      title: "Projects",
      body: "Developer portals, AI assistants, and platforms that reduce friction.",
    },
    camera: {
      position: [-3.6, 11, -70],
      target: [-3.6, 1.5, -104],
      fov: 44,
      mobile: {
        position: [-3.6, 12, -67],
        target: [-3.6, 1.5, -104],
        fov: 50,
      },
    },
    world: {
      fog: 0.013,
      key: 1.43,
      practicals: 0.28,
      particles: 0.12,
      windows: 0.55,
      grade: "neutral",
    },
  },
  {
    id: "contact",
    label: sectionTitle("contact"),
    scrollWeight: 0.8,
    copy: {
      eyebrow: "Get in Touch",
      title: "Contact",
      body: "Interested in collaborating, consulting, or just want to connect? I'd love to hear from you.",
    },
    camera: {
      position: [5, 16, -120],
      target: [-2, 4, -80],
      fov: 46,
      mobile: {
        position: [5, 17, -123],
        target: [-2, 4, -80],
        fov: 54,
      },
    },
    world: {
      fog: 0.009,
      key: 1.4,
      practicals: 0.22,
      particles: 0.1,
      windows: 0.85,
      grade: "warm",
    },
  },
];
