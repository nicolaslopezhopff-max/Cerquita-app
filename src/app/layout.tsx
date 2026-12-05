import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cerquita",
  description: "Profesionales de confianza que vienen a tu casa",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
