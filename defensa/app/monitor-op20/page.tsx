import type { Metadata } from "next";
import { MonitorApp } from "../../apps/monitor/MonitorApp";
import type { RankingOP19 } from "../../apps/monitor/op19";
import ranking from "../../data/op19/ranking.json";
import "../../apps/monitor/monitor.css";
import "../monitor-op19/op19.css";
import "./op20.css";

export const metadata: Metadata = {
  title: "Monitor territorial histórico · OP20 · SAPI",
  description: "Recorrido histórico sincronizado y priorización exploratoria H6.",
};

export default function MonitorOP20Page() {
  return <MonitorApp op19={ranking as RankingOP19} op20 />;
}
