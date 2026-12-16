import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GreenCycle — Smart Waste Collection & Recycling Platform",
  description: "Schedule waste pickups, track recycling impact, and manage collection operations.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
