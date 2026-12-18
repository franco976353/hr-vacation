import type { Metadata } from "next";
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
  metadataBase: new URL("https://hr-vacation.vercel.app"),
  title: "HR Vacation · Gestión Corporativa de Licencias",
  description: "Plataforma corporativa de gestión de vacaciones y licencias de personal",
  openGraph: {
    title: "HR Vacation · Gestión Corporativa de Licencias",
    description: "Plataforma corporativa de gestión de vacaciones y licencias de personal",
    url: "https://hr-vacation.vercel.app",
    siteName: "HR Vacation",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "HR Vacation - Gestión Corporativa de Licencias.",
      },
    ],
    locale: "es_AR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "HR Vacation · Gestión Corporativa de Licencias vacacionales, enfermedad y más.",
    description: "Plataforma corporativa de gestión de vacaciones y licencias de personal. ",
    images: ["/og-image.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body
        className={`${geistSans.variable} ${geistMono.variable} bg-slate-50 text-slate-900 antialiased selection:bg-blue-100 selection:text-blue-900`}
      >
        {children}
      </body>
    </html>
  );
}
