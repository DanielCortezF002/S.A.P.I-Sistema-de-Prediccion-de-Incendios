import type { Metadata } from "next";
import { MonitorApp } from "../../apps/monitor/MonitorApp";
import type { RankingOP19 } from "../../apps/monitor/op19";
import ranking from "../../data/op19/ranking.json";
import "../../apps/monitor/monitor.css";
import "./op19.css";

export const metadata: Metadata = {
  title: "Monitor territorial histórico · OP19 · SAPI",
  description: "Reconstrucción histórica y priorización exploratoria H6 del Modelo D.",
};

export default function MonitorOP19Page() {
  return <MonitorApp op19={ranking as RankingOP19} />;
}
