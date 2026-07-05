import type { Metadata } from "next";
import "./globals.css";
import "leaflet/dist/leaflet.css";

// The app is auth/location driven. Force dynamic rendering globally to avoid
// static-generation redirect/auth loops and build-time browser-client execution.
export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Hook Up Towing Services — Roadside recovery, on demand",
  description:
    "Request a tow truck anywhere in Ghana in minutes. Tell us where you are, what's wrong, and where to go.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-body">{children}</body>
    </html>
  );
}
