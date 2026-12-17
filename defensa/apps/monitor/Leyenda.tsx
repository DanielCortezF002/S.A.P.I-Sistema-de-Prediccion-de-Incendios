"use client";

import { useState } from "react";
import { EXPERIMENTAL } from "./experimental.ts";
import { EVOLUCION, LICENCIA_GOES } from "./evolucion.ts";

/** Las seis clases de marca del mapa: qué representa cada una y qué se puede consultar. */
export function marcas(enEncuadre: number): { id: string; clase: string; nombre: string; que: string; consulta: string }[] {
  return [
    { id: "celdas", clase: "k-celda", nombre: "Celdas territoriales", que: `Cuadrículas fijas para ordenar el territorio: matriz académica de 50 celdas, casillas de extensión y matriz experimental de ${EXPERIMENTAL.celdas.length}. Una celda no es un incendio.`, consulta: "Clic en la celda: sus datos a la hora del reloj." },
    { id: "firms", clase: "k-firms", nombre: "Puntos de calor FIRMS", que: `Círculos: píxeles térmicos de unos 375 m vistos por el satélite S-NPP, unas pocas veces al día (${enEncuadre} en el mapa). El color es la intensidad observada.`, consulta: "Clic en un punto: su detalle. En la línea temporal: todos los de una hora." },
    { id: "goes", clase: "k-goes", nombre: "Píxeles GOES", que: `Cuadros huecos: píxeles de unos 2 km del satélite GOES-16, una imagen cada 10 minutos. Solo hay datos del 2 de febrero 09:00 al 3 a las 08:59 (${EVOLUCION.meta.goesImagenes} imágenes con señal).`, consulta: "Clic en un cuadro: sus imágenes de la última hora. Los puntos tenues son el rastro anterior y no tienen ficha individual." },
    { id: "estacion", clase: "k-estacion", nombre: "Estación meteorológica", que: "Rombo blanco: Rodelillo. Mide temperatura, humedad y viento en ese punto. No es un foco.", consulta: "Clic en el rombo: la medición a la hora del reloj." },
    { id: "eventos", clase: "k-evento", nombre: "Acontecimientos", que: "Números de la línea temporal y de la cronología: avisos, mediciones y detecciones con su fuente. Los de prensa no tienen ubicación en el mapa.", consulta: "Clic en el número: su ficha." },
    { id: "perimetro", clase: "k-perimetro", nombre: "Perímetro final", que: "Contorno rojo de la superficie afectada, medido con una imagen del 5 de febrero. No existía antes de esa hora y por eso no se dibuja antes.", consulta: "Es un resultado completo: no tiene detalle por punto ni por hora." },
  ];
}

export function Leyenda({ enEncuadre }: { enEncuadre: number }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <div className="mon-marcas" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      {abierta && (
        <div className="mon-marcas__caja" role="region" aria-label="Qué es cada marca" data-testid="marcas">
          {marcas(enEncuadre).map((m) => (
            <details key={m.id} name="marca" data-testid={`marca-${m.id}`}>
              <summary><i className={m.clase} aria-hidden="true" /> {m.nombre}</summary>
              <p>{m.que}</p>
              <p className="mon-marcas__c">{m.consulta}</p>
              {m.id === "goes" && <p data-testid="marca-licencia">{LICENCIA_GOES}</p>}
            </details>
          ))}
        </div>
      )}
      <button type="button" className="mon-btn" aria-expanded={abierta} onClick={() => setAbierta((v) => !v)} data-testid="marcas-btn">
        {["k-celda", "k-firms", "k-goes", "k-estacion", "k-perimetro"].map((c) => (<i key={c} className={c} aria-hidden="true" />))} {abierta ? "Cerrar leyenda" : "Qué es cada marca"}
      </button>
    </div>
  );
}
