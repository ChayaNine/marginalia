import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import { APP_NAME } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: `${APP_NAME} — chat with your documents, with receipts`,
    template: `%s · ${APP_NAME}`,
  },
  description:
    "Ask questions about your PDFs, Word files and notes. Every answer cites the exact passage it came from, and questionnaires are drafted for you to review.",
  applicationName: APP_NAME,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
