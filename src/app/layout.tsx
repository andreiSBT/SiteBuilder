import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { LOOK_SCRIPT } from "@/lib/prefs";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Sitebuilder",
  description: "Build a website out of blocks, then put it online.",
  appleWebApp: { title: "Sitebuilder", capable: true, statusBarStyle: "default" },
};

// Tints the browser's own chrome on phones, so the app doesn't sit in a
// mismatched white bar.
export const viewport: Viewport = {
  themeColor: "#6366f1",
  // Installed on an iPhone it reaches the edges of the screen, so globals.css and the
  // editor keep clear of the notch and the bar at the bottom.
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      // The script below has set data-look by the time React looks.
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: LOOK_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
