/**
 * Dev-only Tauri runtime shim.
 *
 * Every Tauri plugin call funnels through `window.__TAURI_INTERNALS__.invoke`,
 * so backing that single entry point is enough to run the entire app in an
 * ordinary browser at `yarn dev`. SQL is answered by sql.js; window, tray and
 * notification commands resolve as no-ops. This exists purely so UI work can be
 * seen and verified without a native build — it is never bundled into the
 * shipped app (see the `import.meta.env.DEV` guard in `main.tsx`).
 *
 * Append `?reset` to the URL to wipe the demo database and re-seed.
 */
import { runMigrations } from "../db/migrations";
import { seedDemoData } from "./seedDemoData";
import { hasRows, openDatabase, runExecute, runSelect } from "./sqlBackend";

type InvokeArgs = Record<string, unknown> | undefined;

function sqlValues(args: InvokeArgs): unknown[] {
  const values = args?.values;
  return Array.isArray(values) ? values : [];
}

async function handleInvoke(command: string, args: InvokeArgs): Promise<unknown> {
  switch (command) {
    case "plugin:sql|load":
      return args?.db ?? "sqlite:yolo.db";
    case "plugin:sql|execute":
      return runExecute(String(args?.query ?? ""), sqlValues(args));
    case "plugin:sql|select":
      return runSelect(String(args?.query ?? ""), sqlValues(args));
    case "plugin:sql|close":
      return true;

    case "plugin:notification|is_permission_granted":
      return true;
    case "plugin:notification|request_permission":
      return "granted";

    case "plugin:opener|open_url":
    case "plugin:opener|open_path":
      window.open(String(args?.url ?? args?.path ?? ""), "_blank", "noopener");
      return null;

    case "plugin:clipboard-manager|write_text":
      await navigator.clipboard?.writeText(String(args?.label ?? args?.text ?? ""));
      return null;

    case "plugin:global-shortcut|is_registered":
      return false;

    default:
      // Tray, window, event, notification-window and file commands: the dev
      // harness has no native side, and every caller treats them as fire-and-
      // forget, so resolving quietly keeps the UI on its normal path.
      return null;
  }
}

let callbackId = 0;

export async function installBrowserRuntime(): Promise<void> {
  await openDatabase();

  const internals = {
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { label: "main" }
    },
    invoke: (command: string, args?: InvokeArgs) => handleInvoke(command, args),
    transformCallback(callback?: (payload: unknown) => void, once = false) {
      const id = ++callbackId;
      const property = `_${id}`;
      Object.defineProperty(window, property, {
        value: (payload: unknown) => {
          if (once) Reflect.deleteProperty(window, property);
          return callback?.(payload);
        },
        configurable: true,
        writable: false
      });
      return id;
    },
    unregisterCallback(id: number) {
      Reflect.deleteProperty(window, `_${id}`);
    },
    convertFileSrc: (path: string) => path
  };

  Object.defineProperty(window, "__TAURI_INTERNALS__", {
    value: internals,
    configurable: true
  });

  // Migrations are normally run by `getDatabase()`; running them here first
  // means the demo seed has tables to write into. Both passes are idempotent.
  await runMigrations({
    execute: async (query, bindValues) => {
      const [rowsAffected, lastInsertId] = runExecute(query, bindValues ?? []);
      return { rowsAffected, lastInsertId };
    },
    select: async (query, bindValues) => runSelect(query, bindValues ?? []) as never
  });

  if (!hasRows("tasks")) {
    seedDemoData();
  }
}
