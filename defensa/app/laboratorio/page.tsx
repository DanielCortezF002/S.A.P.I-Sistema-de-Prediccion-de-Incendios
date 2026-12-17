import type { Metadata } from "next";
import { LabView } from "@dashboard/lab/LabView";
import "@dashboard/dashboard.css";

export const metadata: Metadata = { title: "Laboratorio · SAPI Defensa 2026" };

export default function LaboratorioPage() {
  return (
    <section className="page page--wide">
      <h1>Laboratorio</h1>
      <p>
        Lectura de resultados ya existentes en el repositorio académico; aquí no se calcula ni se entrena nada. Sin resultados ML-01/02/03 hasta que ML-05 los
        apruebe.
      </p>
      <LabView />
    </section>
  );
}
