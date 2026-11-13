import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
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
  title: "TapTracker",
  description:
    "Your grocery list: tap a sticker or type to add, check off in the store.",
  // Home Screen web app on iPhone (ADR 0004). The icon comes from app/apple-icon.png.
  appleWebApp: {
    title: "TapTracker",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#1d9e75",
  // Draw under the notch and home indicator; pages pad with env(safe-area-inset-*).
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
