import type { Metadata } from "next";
import { OpsCenter } from "../../apps/operaciones/OpsCenter";
import "../../apps/operaciones/operaciones.css";

export const metadata: Metadata = { title: "Centro de operaciones · SAPI" };

export default function OperacionesPage() {
  return <OpsCenter />;
}
