import type { Metadata } from "next";
import { MonitorApp } from "../../apps/monitor/MonitorApp";
import "../../apps/monitor/monitor.css";

export const metadata: Metadata = {
  title: "Monitor territorial histórico · SAPI",
  description: "Reproducción descriptiva del megaincendio de febrero de 2024 (Región de Valparaíso) con datos históricos observados y reprocesados.",
};

export default function MonitorPage() {
  return <MonitorApp />;
}
