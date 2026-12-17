import type { ReactNode } from "react";

/**
 * Componentes del sistema de diseño SAPI (FULLSTACK-03): cabecera de módulo,
 * píldora de estado y métrica. Sin datos propios: todo valor llega por props
 * desde snapshots o proveedores tipados.
 */
export function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-header">
      <p className="page-header__eyebrow">{eyebrow}</p>
      <h1 className="page-header__title">{title}</h1>
      {children ? <div className="page-header__body">{children}</div> : null}
    </header>
  );
}

export type StatusKind = "ok" | "warn" | "off" | "info";

export function StatusPill({ kind, children }: { kind: StatusKind; children: ReactNode }) {
  return (
    <span className={`status-pill status-pill--${kind}`}>
      <span className="status-pill__dot" aria-hidden="true" />
      {children}
    </span>
  );
}

export function Metric({
  label,
  value,
  detail,
  testId,
}: {
  label: string;
  value: ReactNode;
  detail?: string;
  testId?: string;
}) {
  return (
    <div className="metric" {...(testId ? { "data-testid": testId } : {})}>
      <dt>{label}</dt>
      <dd className="metric__value">{value}</dd>
      {detail ? <dd className="metric__detail">{detail}</dd> : null}
    </div>
  );
}
