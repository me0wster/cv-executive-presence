import type { Metadata } from "next";
import { personInfo } from "@/lib/data/person";

/**
 * Canonical origin. The bare domain redirects to `www`, so canonical and
 * social URLs use `www` directly. `public/llms.txt` repeats this by hand.
 */
export const siteUrl = "https://www.timothychinkl.dev";

export const siteName = `${personInfo.firstName} ${personInfo.lastName}`;

export const siteDescription =
  "Engineering leader with 10+ years in DevOps, platform engineering, and developer experience. Architecting AI-powered platforms and leading cross-functional teams.";

const title = `${siteName} | ${personInfo.title}`;
const ogImage = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: `${siteName} - ${personInfo.title}`,
};

export const siteMetadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title,
  description: siteDescription,
  icons: {
    icon: "/favicon.svg",
  },
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title,
    description: siteDescription,
    url: "/",
    siteName,
    type: "website",
    locale: "en_US",
    images: [ogImage],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description: siteDescription,
    images: [ogImage],
  },
};
