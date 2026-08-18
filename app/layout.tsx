import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Centro de Disciplina Comercial | Jesús Martín",
  description: "Dashboard personal para controlar actividad, hábitos, embudos y resultados inmobiliarios.",
  icons: {
    icon: "/logo-light.jpg",
    shortcut: "/logo-light.jpg",
  },
  openGraph: {
    title: "Centro de Disciplina Comercial | Jesús Martín",
    description: "Autodisciplina, seguimiento y visualización del proceso inmobiliario.",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Centro de Disciplina Comercial | Jesús Martín",
    description: "Autodisciplina, seguimiento y visualización del proceso inmobiliario.",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-AR">
      <body>{children}</body>
    </html>
  );
}
