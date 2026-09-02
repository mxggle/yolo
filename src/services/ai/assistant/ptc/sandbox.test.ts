import { describe, expect, it } from "vitest";
import { runProgram } from "./sandbox";
import type { HostTool } from "./types";

// ---------------------------------------------------------------------------
// Fake tools
// ---------------------------------------------------------------------------

function echoTool(name = "echo"): HostTool {
  return {
    name,
    execute: async (args: unknown) => ({ echoed: args }),
  };
}

function counterTool(): { tool: HostTool; count: () => number } {
  let n = 0;
  return {
    tool: {
      name: "tick",
      execute: async () => {
        n += 1;
        return { n };
      },
    },
    count: () => n,
  };
}

function rejectingTool(): HostTool {
  return {
    name: "boom",
    execute: async () => {
      throw new Error("host tool failed");
    },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("runProgram — basic call + return value", () => {
  it("calls a read tool and returns a computed value", async () => {
    const result = await runProgram(
      `
      const r = await echo({ hello: "world" });
      return r.echoed.hello + "!";
      `,
      { tools: [echoTool("echo")], timeoutMs: 3000 }
    );
    expect(result.ok).toBe(true);
    expect(result.returnValue).toBe("world!");
    expect(result.calls).toHaveLength(1);
    expect(result.calls[0]).toMatchObject({ name: "echo", args: { hello: "world" } });
    expect(result.calls[0].result).toMatchObject({ echoed: { hello: "world" } });
    expect(result.error).toBeUndefined();
  });
});

describe("runProgram — loop records all calls", () => {
  it("loops N times and records N call entries", async () => {
    const { tool, count } = counterTool();
    const result = await runProgram(
      `
      for (let i = 0; i < 5; i++) {
        await tick();
      }
      return "done";
      `,
      { tools: [tool], timeoutMs: 3000 }
    );
    expect(result.ok).toBe(true);
    expect(result.returnValue).toBe("done");
    expect(result.calls).toHaveLength(5);
    expect(count()).toBe(5);
    for (let i = 0; i < 5; i++) {
      expect(result.calls[i].name).toBe("tick");
    }
  });
});

describe("runProgram — log()", () => {
  it("captures log lines", async () => {
    const result = await runProgram(
      `
      log("hello", 42);
      log("world");
      return null;
      `,
      { tools: [], timeoutMs: 3000 }
    );
    expect(result.ok).toBe(true);
    expect(result.logs).toContain("hello 42");
    expect(result.logs).toContain("world");
  });
});

describe("runProgram — macrotask-resolved host tool (real I/O)", () => {
  it("settles tools whose promises resolve via the macrotask queue (e.g. Tauri IPC)", async () => {
    // Regression: a microtask-only pump yield starves the macrotask queue, so a
    // tool resolved by setTimeout (like an IPC callback) could never settle and
    // the program spun until the deadline. Must complete fast, not at timeout.
    const ioTool: HostTool = {
      name: "io",
      execute: (args: unknown) => new Promise((resolve) => setTimeout(() => resolve({ echoed: args }), 10))
    };
    const started = Date.now();
    const result = await runProgram(
      `
      const a = await io({ n: 1 });
      const b = await io({ n: 2 });
      return a.echoed.n + b.echoed.n;
      `,
      { tools: [ioTool], timeoutMs: 3000 }
    );
    expect(result.ok).toBe(true);
    expect(result.returnValue).toBe(3);
    expect(result.calls).toHaveLength(2);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("runProgram — hung host tool", () => {
  it("returns a timeout error instead of hanging forever", async () => {
    let hostObservedAbort = false;
    const hungTool: HostTool = {
      name: "hang",
      execute: (_args, signal) => new Promise((resolve) => {
        signal?.addEventListener("abort", () => {
          hostObservedAbort = true;
          resolve(null);
        }, { once: true });
      })
    };
    const result = await runProgram(`await hang(); return "never";`, {
      tools: [hungTool],
      timeoutMs: 300
    });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/timeout|interrupt/i);
    expect(hostObservedAbort).toBe(true);
  }, 5000);
});

describe("runProgram — timeout", () => {
  it("returns ok:false with a timeout error and does not hang", async () => {
    const result = await runProgram(
      `while (true) {}`,
      { tools: [], timeoutMs: 200 }
    );
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/timeout|interrupt/i);
  }, 5000);
});

describe("runProgram — pre-aborted signal", () => {
  it("returns ok:false immediately without calling any tools", async () => {
    const { tool, count } = counterTool();
    const ctrl = new AbortController();
    ctrl.abort();
    const result = await runProgram(
      `
      await tick();
      return "never";
      `,
      { tools: [tool], signal: ctrl.signal, timeoutMs: 3000 }
    );
    expect(result.ok).toBe(false);
    expect(result.calls).toHaveLength(0);
    expect(count()).toBe(0);
  });
});

describe("runProgram — resource limits", () => {
  it("rejects oversized source before creating a VM", async () => {
    const result = await runProgram("return 1;", { tools: [], maxCodeBytes: 4 });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("program too large");
  });

  it("rejects oversized host results", async () => {
    const result = await runProgram("return await huge({});", {
      tools: [{ name: "huge", execute: async () => "x".repeat(200) }],
      maxOutputBytes: 64,
      timeoutMs: 3000
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("tool result too large");
    expect(result.partialEffects).toBe(true);
  });

  it("keeps multi-byte logs within the byte budget", async () => {
    const result = await runProgram('log("界".repeat(100)); return "ok";', {
      tools: [],
      maxOutputBytes: 32,
      timeoutMs: 3000
    });
    expect(result.ok).toBe(true);
    expect(new TextEncoder().encode(result.logs.join("")).byteLength).toBeLessThanOrEqual(32);
  });
});

describe("runProgram — maxCalls cap", () => {
  it("returns ok:false with an error mentioning the cap when exceeded", async () => {
    const { tool } = counterTool();
    const result = await runProgram(
      `
      for (let i = 0; i < 20; i++) {
        await tick();
      }
      return "done";
      `,
      { tools: [tool], maxCalls: 3, timeoutMs: 3000 }
    );
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/max.*call|call.*limit|cap/i);
    // At most maxCalls calls should have been recorded before the cap was hit
    expect(result.calls.length).toBeLessThanOrEqual(4);
  });
});

describe("runProgram — syntax error", () => {
  it("returns ok:false, never throws to caller", async () => {
    const result = await runProgram(
      `this is not valid javascript !!!`,
      { tools: [], timeoutMs: 3000 }
    );
    expect(result.ok).toBe(false);
    expect(typeof result.error).toBe("string");
    expect(result.error!.length).toBeGreaterThan(0);
  });
});

describe("runProgram — thrown error inside code", () => {
  it("returns ok:false, never throws to caller", async () => {
    const result = await runProgram(
      `throw new Error("intentional failure");`,
      { tools: [], timeoutMs: 3000 }
    );
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/intentional failure/);
  });
});

describe("runProgram — rejecting host tool", () => {
  it("surfaces as a call error the program can catch without crashing", async () => {
    const result = await runProgram(
      `
      let caught = "";
      try {
        await boom();
      } catch (e) {
        caught = e.message;
      }
      return caught;
      `,
      { tools: [rejectingTool()], timeoutMs: 3000 }
    );
    expect(result.ok).toBe(true);
    expect(result.returnValue).toMatch(/host tool failed/);
    // The call should still be recorded (with error field)
    expect(result.calls).toHaveLength(1);
    expect(result.calls[0].error).toMatch(/host tool failed/);
  });
});
