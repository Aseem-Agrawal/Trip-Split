import type { Metadata, Viewport } from "next";
import { Space_Grotesk, Space_Mono } from "next/font/google";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const spaceMono = Space_Mono({
  variable: "--font-space-mono",
  subsets: ["latin"],
  weight: ["400", "700"],
});

const siteOrigin =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: "TripSplit — Make the plans. Split the good times.",
  description: "Plan group trips together and keep shared expenses easy to settle.",
  openGraph: {
    type: "website",
    title: "TripSplit — Make the plans. Split the good times.",
    description: "Plan group trips together and keep shared expenses easy to settle.",
    images: [
      {
        url: "/brand/og-banner.png?v=3",
        width: 2752,
        height: 1536,
        alt: "TripSplit illustrated expedition ledger",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "TripSplit — Make the plans. Split the good times.",
    description: "Plan group trips together and keep shared expenses easy to settle.",
    images: ["/brand/og-banner.png?v=3"],
  },
  icons: {
    icon: "/brand/logo-icon.png?v=3",
  },
  other: {
    "darkreader-lock": "",
  },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#14151B",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${spaceMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>{children}</body>
    </html>
  );
}
