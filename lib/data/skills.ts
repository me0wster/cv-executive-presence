import type { SkillCategory } from "@/lib/types";

export const skillCategories: SkillCategory[] = [
  {
    id: "platform",
    name: "Platform Engineering",
    skills: [
      { name: "Ansible", proficiency: "proficient" },
      { name: "ArgoCD", proficiency: "proficient" },
      { name: "Backstage", proficiency: "expert" },
      { name: "Crossplane", proficiency: "proficient" },
      { name: "Docker", proficiency: "expert" },
      { name: "Helm", proficiency: "proficient" },
      { name: "Kubernetes", proficiency: "expert" },
      { name: "OpenTelemetry", proficiency: "proficient" },
      { name: "Terraform/Tofu", proficiency: "expert" },
    ],
  },
  {
    id: "cloud",
    name: "Cloud & Infrastructure",
    skills: [
      { name: "AWS", proficiency: "expert" },
      { name: "GCP", proficiency: "proficient" },
      { name: "Azure", proficiency: "familiar" },
    ],
  },
  {
    id: "languages",
    name: "Languages & Frameworks",
    skills: [
      { name: "Bash", proficiency: "proficient" },
      { name: "Go", proficiency: "proficient" },
      { name: "Java", proficiency: "proficient" },
      { name: "Next.js", proficiency: "expert" },
      { name: "Node.js", proficiency: "proficient" },
      { name: "Python", proficiency: "expert" },
      { name: "React", proficiency: "proficient" },
      { name: "TypeScript", proficiency: "proficient" },
    ],
  },
  {
    id: "ai-ml",
    name: "Generative AI",
    skills: [
      { name: "ai-sdk", proficiency: "expert" },
      { name: "LangChain", proficiency: "proficient" },
      { name: "Context Engineering", proficiency: "proficient" },
      { name: "Prompt Engineering", proficiency: "proficient" },
      {
        name: "LLM Compliance, Governance & Ethics",
        proficiency: "proficient",
      },
      { name: "MCP (Model Context Protocol)", proficiency: "expert" },
      { name: "RAG", proficiency: "proficient" },
      { name: "Vector Databases", proficiency: "proficient" },
    ],
  },
  {
    id: "practices",
    name: "Practices & Methodologies",
    skills: [
      { name: "Engineering Leadership", proficiency: "expert" },
      { name: "Mentorship", proficiency: "expert" },
      { name: "Technical Leadership", proficiency: "expert" },
      { name: "DevOps", proficiency: "expert" },
      { name: "CI/CD", proficiency: "expert" },
      { name: "Agile/Scrum", proficiency: "expert" },
      { name: "System Design", proficiency: "expert" },
    ],
  },
  {
    id: "certifications",
    name: "Certifications",
    skills: [
      { name: "Certified Backstage Associate (Exam Developer)" },
      { name: "Certified Cloud Native Platform Engineering Associate (CNPA)" },
      { name: "GitLab Professional Services Engineer" },
      { name: "AWS Solutions Architect Associate" },
    ],
  },
];
