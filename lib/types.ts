export interface PersonInfo {
  firstName: string;
  lastName: string;
  title: string;
  tagline: string;
  animatedSkills: string[];
  email: string;
  linkedIn: string;
  github: string;
  photo: {
    src: string;
    alt: string;
  };
  monogram: string;
}

export interface ExperienceEntry {
  company: string;
  title: string;
  startDate: string;
  endDate?: string;
  location?: string;
  description: string;
  accomplishments: string[];
  technologies?: string[];
}

export interface ProjectEntry {
  id: string;
  title: string;
  description: string;
  longDescription?: string;
  technologies: string[];
  sourceUrl?: string;
}

export type SkillProficiency = "expert" | "proficient" | "familiar";

export interface Skill {
  name: string;
  proficiency?: SkillProficiency;
}

export interface SkillCategory {
  id: string;
  name: string;
  skills: Skill[];
}
