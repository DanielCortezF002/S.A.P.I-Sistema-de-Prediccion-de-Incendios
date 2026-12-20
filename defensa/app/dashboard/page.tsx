import type { Metadata } from "next";
import { DashboardShell } from "@dashboard/DashboardShell";
import "@dashboard/dashboard.css";

export const metadata: Metadata = { title: "Dashboard · SAPI Defensa 2026" };

export default function DashboardPage() {
  return (
    <section className="page page--wide">
      <h1>Dashboard</h1>
      <DashboardShell />
    </section>
  );
}
