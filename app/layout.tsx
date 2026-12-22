import type { Metadata, Viewport } from "next";
import { Playfair_Display, Inter } from "next/font/google";
import type React from "react";

import { PHProvider } from "./providers";
import { siteMetadata } from "@/lib/seo/metadata";
import { buildThemeCss, buildThemeInitScript } from "@/lib/theme/themes";

import "./globals.css";

// Serif font for headings
const playfair = Playfair_Display({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-playfair",
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
});

// Sans-serif font for body text
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = siteMetadata;

// Every theme is light; the browser chrome colour is updated client-side when
// the theme changes.
export const viewport: Viewport = {
  themeColor: "#fbefe6",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${playfair.variable} ${inter.variable}`}
      data-theme="classic"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: buildThemeInitScript() }} />
        <style
          id="world-themes"
          dangerouslySetInnerHTML={{ __html: buildThemeCss() }}
        />
      </head>
      <body className="font-sans antialiased">
        <PHProvider>
          {children}
        </PHProvider>
      </body>
    </html>
  );
}
