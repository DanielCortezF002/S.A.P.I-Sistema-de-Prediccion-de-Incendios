import type { Metadata } from "next";
import { MonitorApp } from "../../apps/monitor/MonitorApp";
import type { RankingOP19 } from "../../apps/monitor/op19";
import ranking from "../../data/op19/ranking.json";
import "../../apps/monitor/monitor.css";
import "../monitor-op19/op19.css";
import "../monitor-op20/op20.css";
import "../monitor-op21/op21.css";
import "../monitor-op22/op22.css";
import "../monitor-op23/op23.css";
import "./op24.css";

export const metadata: Metadata = {
  title: "Monitor territorial histórico · OP26 · SAPI",
  description: "Candidato OP26 de cierre local: reproductor histórico, acontecimientos seleccionables y priorización exploratoria H6.",
};

export default function MonitorOP24Page() {
  return <MonitorApp op19={ranking as RankingOP19} op20 op24 />;
}
