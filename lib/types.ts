/**
 * Type definitions for Executive CV
 * Based on data-model.md from specs/002-executive-redesign/
 */

// ============================================================================
// Person & Identity
// ============================================================================

export interface PersonInfo {
  firstName: string;
  lastName: string;
  title: string;
  tagline: string;
  animatedSkills: string[];
  email: string;
  linkedIn?: string;
  github?: string;
  photo?: {
    src: string;
    alt: string;
  };
  monogram?: string;
}

// ============================================================================
// Experience
// ============================================================================

export interface ExperienceEntry {
  company: string;
  title: string;
  startDate: string;
  endDate?: string;
  location?: string;
  description: string;
  accomplishments: string[];
  technologies?: string[];
  order: number;
}

// ============================================================================
// Projects
// ============================================================================

export type SourcePlatform = "github" | "gitlab";

export interface ProjectEntry {
  id: string;
  title: string;
  description: string;
  longDescription?: string;
  technologies: string[];
  url?: string;
  sourceUrl?: string;
  sourceType?: SourcePlatform;
  featured: boolean;
  order: number;
}

// ============================================================================
// Skills
// ============================================================================

export type SkillProficiency = "expert" | "proficient" | "familiar";

export interface Skill {
  name: string;
  proficiency?: SkillProficiency;
}

export interface SkillCategory {
  id: string;
  name: string;
  skills: Skill[];
  order: number;
}
