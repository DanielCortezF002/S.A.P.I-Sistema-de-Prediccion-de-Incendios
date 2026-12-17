/** Utilidades comunes de tools/ (solo Node, solo biblioteca estándar). */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

export function sha256(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

export function sha256File(path: string): string {
  return sha256(readFileSync(path));
}

/** JSON determinista: claves en el orden de inserción, indentación 1, LF final. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, null, 1) + "\n";
}

export function writeFileEnsured(path: string, data: string | Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

export const DEFAULT_ACADEMIC_REPO = "C:/Proyecto SAPI/SAPI";

export function academicRepoPath(): string {
  return process.env.SAPI_ACADEMIC_REPO ?? DEFAULT_ACADEMIC_REPO;
}

/**
 * Acceso de SOLO LECTURA al repo académico. Solo se permiten `rev-parse` y
 * `show`; cualquier otro subcomando se rechaza. Nunca checkout/stash/fetch.
 */
export class ReadOnlyGit {
  readonly repo: string;
  constructor(repo: string) {
    this.repo = repo;
  }

  available(): boolean {
    if (!existsSync(this.repo)) return false;
    try {
      this.run(["rev-parse", "--git-dir"]);
      return true;
    } catch {
      return false;
    }
  }

  private run(args: string[]): Buffer {
    const sub = args[0];
    if (sub !== "rev-parse" && sub !== "show") {
      throw new Error(`git ${sub} no permitido: el repo académico es de solo lectura`);
    }
    return execFileSync("git", ["-C", this.repo, "--no-optional-locks", ...args], {
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 256 * 1024 * 1024,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0" },
    });
  }

  /** Resuelve una referencia a SHA de commit completo (40 hex). */
  resolveCommit(ref: string): string {
    return this.run(["rev-parse", "--verify", `${ref}^{commit}`]).toString("utf8").trim();
  }

  /** Bytes exactos del blob (sin conversión de fin de línea). */
  showBlob(sha: string, path: string): Buffer {
    return this.run(["show", `${sha}:${path}`]);
  }
}
