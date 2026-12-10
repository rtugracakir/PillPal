import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PillPal: medication safety assistant",
  description: "Snap a photo of a medicine box, check interactions against official FDA label data, get reminders and a doctor-ready summary.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "PillPal", statusBarStyle: "default" },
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
