import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "HomeCraft — 2D to 3D home design studio",
  description: "Design a house from a 2D floor plan to a furnished 3D home, walk through it, and present it cinematically.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
