/**
 * Browser-only SQLite backend (dev harness).
 *
 * The real app talks to SQLite through Tauri's `plugin:sql` commands, which do
 * not exist in a plain browser. This backs the exact same command surface with
 * sql.js (SQLite compiled to WebAssembly) so the whole UI — migrations, stores,
 * every page — runs at `yarn dev` for visual work. Never bundled: the only
 * importer is `browserRuntime.ts`, which is dynamically imported under
 * `import.meta.env.DEV`.
 */
import initSqlJs, { type Database } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";

const STORAGE_KEY = "yolo:dev:sqlite";

let database: Database | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

/** SQLite accepts `$1` as a named parameter, so positional binds from the
 *  repositories are re-keyed rather than rewritten. */
function toNamedParams(values: unknown[]): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  values.forEach((value, index) => {
    params[`$${index + 1}`] =
      value === undefined ? null : typeof value === "boolean" ? Number(value) : value;
  });
  return params;
}

function schedulePersist(): void {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    if (!database) return;
    try {
      const bytes = database.export();
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      localStorage.setItem(STORAGE_KEY, btoa(binary));
    } catch {
      // Over quota or private mode — the in-memory database still works.
    }
  }, 400);
}

function restore(): Uint8Array | undefined {
  if (new URLSearchParams(location.search).has("reset")) {
    localStorage.removeItem(STORAGE_KEY);
    return undefined;
  }
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return undefined;
  try {
    const binary = atob(stored);
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return undefined;
  }
}

export async function openDatabase(): Promise<Database> {
  if (database) return database;
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  database = new SQL.Database(restore());
  return database;
}

export function runExecute(query: string, values: unknown[]): [number, number] {
  const db = database;
  if (!db) throw new Error("dev sqlite backend not initialized");
  db.run(query, toNamedParams(values) as never);
  schedulePersist();
  const [row] = db.exec("SELECT last_insert_rowid() AS id");
  return [db.getRowsModified(), Number(row?.values?.[0]?.[0] ?? 0)];
}

export function runSelect(query: string, values: unknown[]): Array<Record<string, unknown>> {
  const db = database;
  if (!db) throw new Error("dev sqlite backend not initialized");
  const statement = db.prepare(query);
  try {
    if (values.length) statement.bind(toNamedParams(values) as never);
    const rows: Array<Record<string, unknown>> = [];
    while (statement.step()) rows.push(statement.getAsObject());
    return rows;
  } finally {
    statement.free();
  }
}

export function hasRows(table: string): boolean {
  try {
    return (runSelect(`SELECT COUNT(*) AS count FROM ${table}`, [])[0]?.count as number) > 0;
  } catch {
    return false;
  }
}
