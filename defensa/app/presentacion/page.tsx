import type { Metadata } from "next";
import { Presentacion } from "@presentacion/componentes/Presentacion";

export const metadata: Metadata = { title: "Presentación · SAPI Defensa 2026" };

export default function PresentacionPage() {
  // El deck ocupa toda la ventana (position: fixed); el marcador mantiene <main> con tamaño.
  return (
    <>
      <div className="pres-reserva" aria-hidden="true" />
      <Presentacion />
    </>
  );
}
