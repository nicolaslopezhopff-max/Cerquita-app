import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/Auth";

export const metadata: Metadata = {
  title: "Cerquita",
  description: "Profissionais de confiança que vão até a sua casa, no seu condomínio.",
  appleWebApp: { capable: true, title: "Cerquita", statusBarStyle: "default" },
  icons: { icon: "/icone-192.png", apple: "/icone-180.png" },
};

export const viewport: Viewport = {
  themeColor: "#c65d3b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
