import { ScrollWorldExperience } from "@/components/world/ScrollWorldExperience";
import { generatePersonJsonLd } from "@/lib/seo/structured-data";

// Re-render daily so the current role's duration and the footer year stay right.
export const revalidate = 86400;

export default function Page() {
  // Passed down rather than read in client components, so the server HTML and
  // hydration always agree on the date.
  const currentMonth = new Date().toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: generatePersonJsonLd() }}
      />
      <ScrollWorldExperience currentMonth={currentMonth} />
    </>
  );
}
