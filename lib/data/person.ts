import type { PersonInfo } from "@/lib/types";

export const personInfo: PersonInfo = {
  firstName: "Timothy",
  lastName: "Chin",
  title: "Technical Leader",
  tagline:
    "Scaling DevEx and DevOps in Engineering Teams with AI powered solutions",
  animatedSkills: [
    "Engineering Leader",
    "DevOps",
    "Platform Engineering",
    "Developer Experience",
    "Kubernetes",
    "Gen AI",
    "TypeScript",
    "React",
    "Next.js",
    "Internal Developer Portals",
    "Cloud Architecture",
    "System Design",
  ],
  location: "",
  email: "timothyckl@gmail.com",
  linkedIn: "https://www.linkedin.com/in/timothychinkl",
  github: "https://github.com/me0wster",
  photo: {
    src: "/images/profile.jpg",
    alt: "Timothy Chin",
  },
  monogram: "TC",
};

export const aboutContent = {
  headline:
    "Scaling DevEx and DevOps in Engineering Teams with AI powered solutions",
  subheadline:
    "Over a decade of expertise in building scalable systems and leading high-performing teams",
  paragraphs: [
    "Timothy is an Engineering Leader who builds engineering organizations, sets technical direction, and ships platforms that help engineers do their best work. He has grown teams from the ground up, made high-stakes architecture decisions, and driven execution through thoughtful planning and strong cross-functional alignment. He has managed consultants supporting 100+ engineers across enterprise clients and architected multi-cloud platforms and internal products that reduce developer friction, improve reliability, and accelerate delivery.",
    "When problems surface, Timothy's instinct is to investigate before prescribing. He digs into the issue independently first, understanding the root cause, the constraints, and the trade-offs; then constructs an incremental solution to present to the team for deliberate, well-understood execution. This style is built on conviction over assumption, and clarity over speed. He turns broad technical vision into deliverable outcomes, balancing tough architectural trade-offs with the discipline of \"what's the right decision right now.\" He communicates regularly with executives and stakeholders across business units, summarizing team progress, leading technical discussions, and owning incident and RCA reporting when things get hard.",
    "Timothy is particularly focused on AI — not as a trend, but as infrastructure. At Venue.sh, he is spearheading the agentic AI initiative, transforming the developer portal into a conversational interface that understands how engineering teams work and meets them where they are.",
    "He cares deeply about building teams that are trusted, effective, and proud of what they ship. The through line across his career is consistent: create leverage, reduce friction, and help great engineers do great work.",
  ],
  tagline: "Per aspera ad astra",
  highlights: [
    { value: "10+", label: "Years building platforms and teams" },
    { value: "100+", label: "Engineers supported across enterprise clients" },
    { value: "90%", label: "Fewer support tickets via the Gen AI portal" },
    { value: "$100K+", label: "Saved migrating key customers to AWS" },
  ],
};
