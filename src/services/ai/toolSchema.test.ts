import { describe, expect, it } from "vitest";
import { nativeToolSpecs } from "./assistant/agentTools/registry";
import { toGeminiFunctionParameters, toGeminiSchema } from "./toolSchema";

/** Every keyword Gemini's `Schema` protobuf declares. Anything else in a
 *  request body fails to parse with "Unknown name ... Cannot find field". */
const GEMINI_KEYWORDS = new Set([
  "type",
  "format",
  "title",
  "description",
  "nullable",
  "default",
  "items",
  "minItems",
  "maxItems",
  "enum",
  "properties",
  "required",
  "minProperties",
  "maxProperties",
  "minimum",
  "maximum",
  "minLength",
  "maxLength",
  "pattern",
  "example",
  "anyOf",
  "propertyOrdering"
]);

function collectUnsupported(node: unknown, path = "$", found: string[] = []): string[] {
  if (typeof node !== "object" || node === null || Array.isArray(node)) return found;
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    if (!GEMINI_KEYWORDS.has(key)) {
      found.push(`${path}.${key}`);
      continue;
    }
    if (key === "properties") {
      for (const [name, child] of Object.entries(value as Record<string, unknown>)) {
        collectUnsupported(child, `${path}.properties.${name}`, found);
      }
    } else if (key === "items") {
      collectUnsupported(value, `${path}.items`, found);
    } else if (key === "anyOf" && Array.isArray(value)) {
      value.forEach((branch, i) => collectUnsupported(branch, `${path}.anyOf[${i}]`, found));
    }
  }
  return found;
}

describe("toGeminiSchema", () => {
  it("converts exclusive bounds, which Gemini has no field for", () => {
    expect(toGeminiSchema({ type: "number", exclusiveMinimum: 0 })).toEqual({ type: "number", minimum: 0 });
    expect(toGeminiSchema({ type: "number", exclusiveMaximum: 10 })).toEqual({ type: "number", maximum: 10 });
  });

  it("keeps an explicit inclusive bound over the exclusive one", () => {
    expect(toGeminiSchema({ type: "number", minimum: 1, exclusiveMinimum: 0 })).toEqual({
      type: "number",
      minimum: 1
    });
  });

  it("folds the anyOf null branch into nullable", () => {
    expect(toGeminiSchema({ anyOf: [{ type: "string" }, { type: "null" }] })).toEqual({
      type: "string",
      nullable: true
    });
  });

  it("folds a nullable type array into nullable", () => {
    expect(toGeminiSchema({ type: ["string", "null"] })).toEqual({ type: "string", nullable: true });
  });

  it("keeps a genuine anyOf and drops the contradicting sibling type", () => {
    expect(toGeminiSchema({ anyOf: [{ type: "string" }, { type: "number", exclusiveMinimum: 0 }] })).toEqual({
      anyOf: [{ type: "string" }, { type: "number", minimum: 0 }]
    });
  });

  it("drops keywords outside the subset but keeps supported neighbours", () => {
    const converted = toGeminiSchema({
      type: "object",
      additionalProperties: { type: "string" },
      propertyNames: { type: "string" },
      $schema: "https://json-schema.org/draft/2020-12/schema",
      description: "kept",
      properties: { a: { type: "string", minLength: 1, multipleOf: 2 } },
      required: ["a"]
    });
    expect(converted).toEqual({
      type: "object",
      description: "kept",
      properties: { a: { type: "string", minLength: 1 } },
      required: ["a"]
    });
  });

  it("rewrites const as a single-value enum and drops non-string enums", () => {
    expect(toGeminiSchema({ type: "string", const: "today" })).toEqual({ type: "string", enum: ["today"] });
    expect(toGeminiSchema({ type: "number", enum: [1, 2] })).toEqual({ type: "number" });
  });

  it("drops a format the declared type does not support", () => {
    expect(toGeminiSchema({ type: "string", format: "date-time" })).toEqual({
      type: "string",
      format: "date-time"
    });
    expect(toGeminiSchema({ type: "string", format: "uuid" })).toEqual({ type: "string" });
  });

  it("drops required names whose property was dropped", () => {
    expect(toGeminiSchema({ type: "object", properties: {}, required: ["gone"] })).toEqual({ type: "object" });
  });

  it("recurses into array items", () => {
    expect(toGeminiSchema({ type: "array", items: { type: "string", multipleOf: 2 }, maxItems: 6 })).toEqual({
      type: "array",
      items: { type: "string" },
      maxItems: 6
    });
  });
});

describe("toGeminiFunctionParameters", () => {
  it("omits parameters for a tool that takes no arguments", () => {
    // Gemini rejects an OBJECT schema whose properties map is empty.
    expect(toGeminiFunctionParameters({ type: "object", properties: {} })).toBeUndefined();
    expect(toGeminiFunctionParameters(undefined)).toBeUndefined();
  });

  it("keeps parameters for a tool that declares arguments", () => {
    expect(
      toGeminiFunctionParameters({
        type: "object",
        properties: { task_id: { type: "string", minLength: 1 } },
        required: ["task_id"]
      })
    ).toEqual({
      type: "object",
      properties: { task_id: { type: "string", minLength: 1 } },
      required: ["task_id"]
    });
  });
});

describe("every registered agent tool", () => {
  const specs = nativeToolSpecs();

  it("is declarable to Gemini without an unsupported keyword", () => {
    // Regression guard: `.positive()` used to emit `exclusiveMinimum`, which
    // 400'd the whole turn for Gemini users. A new Zod refinement in any tool
    // fails here instead of in production.
    const offenders = specs.flatMap((spec) => {
      const parameters = toGeminiFunctionParameters(spec.parameters);
      return parameters ? collectUnsupported(parameters, spec.name) : [];
    });
    expect(offenders).toEqual([]);
  });

  it("emits standard JSON Schema, never the OpenAPI 3.0 spelling", () => {
    // `{minimum: 0, exclusiveMinimum: true}` is neither valid JSON Schema nor
    // parseable by Gemini; a numeric exclusive bound is the correct form.
    const raw = JSON.stringify(specs.map((spec) => spec.parameters));
    expect(raw).not.toContain('"exclusiveMinimum":true');
    expect(raw).not.toContain('"nullable"');
  });

  it("still constrains the numeric fields that triggered the outage", () => {
    const byName = new Map(specs.map((spec) => [spec.name, spec]));
    for (const [tool, field] of [
      ["find_free_slots", "duration_minutes"],
      ["create_task", "estimated_minutes"],
      ["update_task", "estimated_minutes"]
    ] as const) {
      const properties = byName.get(tool)?.parameters?.properties as Record<string, unknown>;
      expect(properties[field]).toEqual({ type: "number", exclusiveMinimum: 0 });
      const gemini = toGeminiFunctionParameters(byName.get(tool)?.parameters) as Record<string, unknown>;
      expect((gemini.properties as Record<string, unknown>)[field]).toEqual({ type: "number", minimum: 0 });
    }
  });
});
