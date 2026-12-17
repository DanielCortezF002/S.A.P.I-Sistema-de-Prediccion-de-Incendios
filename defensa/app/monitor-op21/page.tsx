import type { Metadata } from "next";
import { MonitorApp } from "../../apps/monitor/MonitorApp";
import type { RankingOP19 } from "../../apps/monitor/op19";
import ranking from "../../data/op19/ranking.json";
import "../../apps/monitor/monitor.css";
import "../monitor-op19/op19.css";
import "../monitor-op20/op20.css";
import "./op21.css";

export const metadata: Metadata = {
  title: "Monitor territorial histórico · OP21 · SAPI",
  description: "Reproductor histórico único con priorización exploratoria H6 y fuentes documentadas.",
};

export default function MonitorOP21Page() {
  return <MonitorApp op19={ranking as RankingOP19} op20 op21 />;
}
