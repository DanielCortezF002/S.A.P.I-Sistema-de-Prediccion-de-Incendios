import type { Metadata } from "next";
import Link from "next/link";
import "@shared/tokens/tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "SAPI · Inteligencia territorial",
  description:
    "SAPI: plataforma de inteligencia territorial de Valparaíso. Centro de operaciones, dashboard de riesgo, laboratorio científico y centro de datos (export estático, offline).",
};

const NAV = [
  { href: "/operaciones/", label: "Centro de operaciones" },
  { href: "/dashboard/", label: "Dashboard" },
  { href: "/laboratorio/", label: "Laboratorio" },
  { href: "/evidencias/", label: "Centro de datos" },
] as const;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <a className="skip-link" href="#contenido">
          Saltar al contenido
        </a>
        <header className="site-header">
          <Link href="/" className="site-header__brand" aria-label="SAPI, inicio">
            <span className="site-brand__mark" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 26 26" focusable="false">
                <rect x="1" y="1" width="10" height="10" fill="#7FD1E0" />
                <rect x="13" y="1" width="10" height="10" fill="#FF7A29" />
                <rect x="1" y="13" width="10" height="10" fill="#0F3547" stroke="#7FD1E0" />
                <rect x="13" y="13" width="10" height="10" fill="#F2B544" />
              </svg>
            </span>
            <span>
              <strong>SAPI</strong>
              <small>Inteligencia territorial</small>
            </span>
          </Link>
          <nav aria-label="Módulos SAPI">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href}>
                {n.label}
              </Link>
            ))}
          </nav>
          <Link href="/presentacion/" className="site-header__academic">
            Presentación académica
          </Link>
        </header>
        <main id="contenido">{children}</main>
      </body>
    </html>
  );
}
