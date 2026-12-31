import type { Metadata, Viewport } from "next";
import "./globals.css";
import { NavigationHistoryTracker } from "@/components/SmartBackButton";

export const metadata: Metadata = {
  title: "سامانه انبارداری و تدارکات | شرکت نمونه صنعتی",
  description:
    "سیستم جامع اتوماسیون درخواست کالا از انبار، کنترل موجودی، تدارکات و خرید — پروژه اجرایی نمونه",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "انبار نصر",
  },
};

export const viewport: Viewport = {
  themeColor: "#0a1628",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <head>
        <link rel="stylesheet" href="/fonts/vazirmatn.css" />
      </head>
      <body className="min-h-screen bg-slate-100 text-slate-900 antialiased transition-colors duration-200">
        <NavigationHistoryTracker />
        {children}
      </body>
    </html>
  );
}
