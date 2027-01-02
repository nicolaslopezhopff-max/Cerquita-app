import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Suspense } from "react";
import { AuthProvider } from "@/components/Auth";
import { Menu } from "@/components/Menu";

export const metadata: Metadata = {
  title: "Cerquita",
  description: "Profissionais de confiança que vão até a sua casa, no seu condomínio.",
  appleWebApp: { capable: true, title: "Cerquita", statusBarStyle: "default" },
  icons: { icon: "/icone-192.png", apple: "/icone-180.png" },
};

export const viewport: Viewport = {
  themeColor: "#bb5230",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>
        <AuthProvider>
          {children}
          <Suspense fallback={null}><Menu /></Suspense>
        </AuthProvider>
      </body>
    </html>
  );
}
