import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Metadados - Limpeza de Metadados de Mídia",
  description: "Remova metadados de imagens e vídeos sem perda de qualidade",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body suppressHydrationWarning className="bg-zinc-950 text-zinc-100 min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}
