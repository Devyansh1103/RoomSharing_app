import type { Metadata, Viewport } from "next";
import { Figtree, Fraunces } from "next/font/google";
import { brand } from "@/config/brand";
import "./globals.css";

/* Figtree: friendly, highly legible UI sans. Fraunces: warm display serif for headings only. */
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"], display: "swap" });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: `${brand.name} — ${brand.tagline}`, template: `%s · ${brand.name}` },
  description:
    "Find compatible roommates and shared accommodation. Browse people and rooms side by side, with lifestyle compatibility explained.",
};

export const viewport: Viewport = {
  themeColor: "#faf7f2",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${figtree.variable} ${fraunces.variable}`}>
      <body className="min-h-dvh">
        <a
          href="#main"
          className="sr-only z-[100] rounded-md bg-primary-600 px-4 py-2 font-semibold text-ink-inverse focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
