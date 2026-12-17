import type { ReactNode } from "react";
import type { Snapshot } from "@shared/schemas/types";
import { DataTag } from "@shared/ui/DataTag";
import { pedidoAnchor, type SnapshotRequest } from "./pending";

/**
 * Contenedor de todo elemento visual del dashboard/laboratorio. Lleva
 * `data-visual` y SIEMPRE un DataTag (las pruebas lo comprueban).
 */
export function Visual({
  id,
  title,
  children,
  tags,
  className,
}: {
  id: string;
  title: ReactNode;
  children?: ReactNode;
  tags: ReactNode;
  className?: string;
}) {
  return (
    <section className={`visual${className ? ` ${className}` : ""}`} data-visual={id} aria-labelledby={`v-${id}`}>
      <h2 className="visual__title" id={`v-${id}`}>
        {title}
      </h2>
      {children}
      <div className="visual__tags">{tags}</div>
    </section>
  );
}

/** DataTag de un snapshot existente. */
export function SnapTag({ snap }: { snap: Snapshot }) {
  return <DataTag clase={snap.clase} fuente={snap.fuente} sha256={snap.sha256} refId={snap.id} {...(snap.rotulo ? { rotulo: snap.rotulo } : {})} />;
}

/** DataTag de un bloque sin snapshot: clase pendiente_validacion, enlace al pedido. */
export function PendingTag({ req }: { req: SnapshotRequest }) {
  return <DataTag clase="pendiente_validacion" fuente={req.fuente} sha256={req.sha256} refId={pedidoAnchor(req)} rotulo="pendiente de snapshot" />;
}

/** Cuerpo de un bloque "pendiente de snapshot". No muestra ningún valor del archivo de origen. */
export function PendingBody({ req }: { req: SnapshotRequest }) {
  return (
    <div className="pending" data-pending={req.id}>
      <p className="pending__title">
        <strong>Pendiente de snapshot.</strong> Este bloque no muestra valores hasta que Release importe{" "}
        <code>{req.fuente.ruta}</code> como <code>{req.archivo}</code>.
      </p>
      {req.motivoPendiente ? <p className="small">{req.motivoPendiente}</p> : null}
      <p className="small">
        Pedido <code>{req.id}</code> · ver <a href={`/evidencias/#${pedidoAnchor(req)}`}>detalle del pedido</a>.
      </p>
    </div>
  );
}
