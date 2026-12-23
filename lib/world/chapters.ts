import { aboutContent, personInfo } from "@/lib/data/person";
import type { WorldChapter } from "@/lib/world/types";

/*
 * The flight, in world units (45 m; +x east, -z north) over the real city:
 * from the harbour, up the Hudson shore past One World Trade Center, over the
 * Village, past the Empire State Building, over Billionaires' Row, then a turn
 * above Central Park to look back at Midtown.
 */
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
      position: [8, 5.5, 236],
      target: [11.2, 5.6, 190],
      fov: 42,
      mobile: {
        position: [10, 6.5, 240],
        target: [15.5, 5.4, 190],
        fov: 50,
      },
    },
    world: {
      fog: 0.0044,
      key: 1.54,
      practicals: 0.2,
      particles: 0.12,
      windows: 0.12,
    },
  },
  {
    id: "about",
    label: "About",
    scrollWeight: 0.85,
    copy: {
      eyebrow: "Who I Am",
      title: aboutContent.headline,
      body: aboutContent.subheadline,
    },
    camera: {
      position: [6, 9, 196],
      target: [12.5, 3, 132],
      fov: 44,
      mobile: {
        position: [6, 10, 199],
        target: [12.5, 3, 132],
        fov: 50,
      },
    },
    world: {
      fog: 0.0045,
      key: 1.47,
      practicals: 0.25,
      particles: 0.14,
      windows: 0.18,
    },
  },
  {
    id: "experience",
    label: "Experience",
    scrollWeight: 1,
    copy: {
      eyebrow: "Career Journey",
      title: "Experience",
      body: "Leading DevOps and platform engineering across enterprise and product teams.",
    },
    camera: {
      position: [9, 9.5, 140],
      target: [14.5, 4.5, 88],
      fov: 44,
      mobile: {
        position: [9, 10.5, 143],
        target: [14.5, 4.5, 88],
        fov: 50,
      },
    },
    world: {
      fog: 0.0045,
      key: 1.4,
      practicals: 0.3,
      particles: 0.16,
      windows: 0.28,
    },
  },
  {
    id: "skills",
    label: "Skills",
    scrollWeight: 0.9,
    copy: {
      eyebrow: "Expertise",
      title: "Skills",
      body: "Platform engineering, cloud architecture, and generative AI at scale.",
    },
    camera: {
      position: [9, 10, 102],
      target: [13.5, 6, 50],
      fov: 46,
      mobile: {
        position: [9, 11, 104],
        target: [13.5, 6, 50],
        fov: 52,
      },
    },
    world: {
      fog: 0.0044,
      key: 1.37,
      practicals: 0.35,
      particles: 0.15,
      windows: 0.4,
    },
  },
  {
    id: "projects",
    label: "Projects",
    scrollWeight: 0.9,
    copy: {
      eyebrow: "Selected Work",
      title: "Projects",
      body: "Developer portals, AI assistants, and platforms that reduce friction.",
    },
    camera: {
      position: [10.4, 12, 60],
      target: [11, 1, 8],
      fov: 44,
      mobile: {
        position: [10, 12, 56],
        target: [11, 1, 8],
        fov: 50,
      },
    },
    world: {
      fog: 0.0043,
      key: 1.43,
      practicals: 0.28,
      particles: 0.12,
      windows: 0.55,
    },
  },
  {
    id: "contact",
    label: "Contact",
    scrollWeight: 0.8,
    copy: {
      eyebrow: "Get in Touch",
      title: "Contact",
      body: "Interested in collaborating, consulting, or just want to connect? I'd love to hear from you.",
    },
    camera: {
      position: [-11, 12, -30],
      target: [15, 3, 42],
      fov: 46,
      mobile: {
        position: [-11, 13, -32],
        target: [15, 3, 42],
        fov: 54,
      },
    },
    world: {
      fog: 0.0036,
      key: 1.4,
      practicals: 0.22,
      particles: 0.1,
      windows: 0.85,
    },
  },
];
