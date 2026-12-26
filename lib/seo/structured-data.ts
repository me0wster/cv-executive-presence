import { experienceEntries } from "@/lib/data/experience";
import { personInfo } from "@/lib/data/person";
import { siteDescription, siteName, siteUrl } from "@/lib/seo/metadata";

const currentRole = experienceEntries.find((entry) => !entry.endDate);

/**
 * Schema.org Person. Name, role and employer come from the CV data;
 * `knowsAbout` and `address` are written by hand.
 */
const personStructuredData = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: siteName,
  jobTitle: personInfo.title,
  description: siteDescription,
  url: siteUrl,
  image: personInfo.photo ? `${siteUrl}${personInfo.photo.src}` : undefined,
  sameAs: [personInfo.linkedIn, personInfo.github].filter(Boolean),
  worksFor: currentRole
    ? { "@type": "Organization", name: currentRole.company }
    : undefined,
  knowsAbout: [
    "DevOps",
    "Platform Engineering",
    "Developer Experience",
    "Kubernetes",
    "Generative AI",
    "TypeScript",
    "React",
    "Cloud Architecture",
    "Next.js",
    "Backstage",
  ],
  address: {
    "@type": "PostalAddress",
    addressLocality: "New York",
    addressCountry: "US",
  },
};

/** JSON-LD for an inline script tag, with `<` escaped so it can't close the tag. */
export function generatePersonJsonLd(): string {
  return JSON.stringify(personStructuredData).replace(/</g, "\\u003c");
}
