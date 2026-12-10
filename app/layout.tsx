import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kutu: your medicine cabinet, with sources",
  description: "Photograph your medicine boxes. Kutu checks them against official FDA labels, shows the source for every warning, tracks expiry dates and helps families care for each other.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "Kutu", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0d6e63",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
