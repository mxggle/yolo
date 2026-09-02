/**
 * Provider-side adaptation of tool parameter schemas.
 *
 * Tool parameters are authored once as Zod and emitted as JSON Schema
 * (draft 2020-12) by the agent-tool registry. Anthropic and OpenAI consume that
 * document directly. Gemini does not: its `Schema` is a hand-picked OpenAPI 3.0
 * subset modelled as a protobuf message, so a keyword outside that subset is not
 * ignored — the request fails to parse and the whole turn dies with
 * `Unknown name "exclusiveMinimum" ... Cannot find field`.
 *
 * This module narrows a JSON Schema to what Gemini can actually parse, so a new
 * Zod refinement in any tool can never again take the assistant offline for
 * Gemini users.
 */

/** Keywords Gemini's `Schema` message declares. Anything else is dropped. */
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

/** `format` is validated against the type, and an unknown value is rejected. */
const GEMINI_FORMATS: Record<string, Set<string>> = {
  string: new Set(["date-time", "enum"]),
  number: new Set(["float", "double"]),
  integer: new Set(["int32", "int64"])
};

type Schema = Record<string, unknown>;

function isSchema(value: unknown): value is Schema {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Split a JSON Schema `type` (string or array) into its non-null types plus a
 *  nullability flag, which is how Gemini spells the same thing. */
function splitType(raw: unknown): { types: string[]; nullable: boolean } {
  const list = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  const types = list.filter((t): t is string => typeof t === "string" && t !== "null");
  return { types, nullable: types.length !== list.length };
}

function convert(node: Schema): Schema {
  const out: Schema = {};
  let nullable = node.nullable === true;

  const { types, nullable: nullableType } = splitType(node.type);
  if (nullableType) nullable = true;

  // `.nullable()` compiles to `anyOf: [T, {type: "null"}]` in draft 2020-12.
  // Fold that back into Gemini's `nullable` rather than shipping a null branch
  // it has no type for.
  let branches: Schema[] | undefined;
  if (Array.isArray(node.anyOf)) {
    const kept: Schema[] = [];
    for (const branch of node.anyOf) {
      if (!isSchema(branch)) continue;
      const split = splitType(branch.type);
      if (split.nullable && split.types.length === 0) {
        nullable = true;
        continue;
      }
      kept.push(convert(branch));
    }
    if (kept.length === 1) {
      // A single surviving branch is just that schema — inline it so the common
      // `string | null` case stays a plain typed field.
      Object.assign(out, kept[0]);
    } else if (kept.length > 1) {
      branches = kept;
    }
  }

  if (branches) {
    // `anyOf` carries the typing; a sibling `type` would contradict it.
    out.anyOf = branches;
    delete out.type;
  } else if (out.type === undefined) {
    if (types.length === 1) out.type = types[0];
    else if (types.length > 1) out.anyOf = types.map((type) => ({ type }));
  }

  const declaredType = typeof out.type === "string" ? out.type : undefined;

  for (const [key, value] of Object.entries(node)) {
    switch (key) {
      case "type":
      case "anyOf":
      case "nullable":
        break;
      case "properties": {
        if (!isSchema(value)) break;
        const properties: Schema = {};
        for (const [name, child] of Object.entries(value)) {
          if (isSchema(child)) properties[name] = convert(child);
        }
        // Gemini rejects an OBJECT schema whose `properties` map is empty.
        if (Object.keys(properties).length > 0) out.properties = properties;
        break;
      }
      case "items":
        if (isSchema(value)) out.items = convert(value);
        break;
      case "required":
        if (Array.isArray(value)) out.required = value.filter((name) => typeof name === "string");
        break;
      case "const":
        // No `const` field; a one-value `enum` says the same thing.
        if (typeof value === "string") out.enum = [value];
        break;
      case "enum":
        // Enum values are proto strings, so a non-string member would be
        // rejected outright. Drop the constraint rather than the request.
        if (Array.isArray(value) && value.every((item) => typeof item === "string")) out.enum = value;
        break;
      case "exclusiveMinimum":
        // Gemini has no exclusive bounds. `minimum` is the closest supported
        // hint; Zod still rejects an out-of-range value when the call executes.
        if (typeof value === "number" && node.minimum === undefined) out.minimum = value;
        break;
      case "exclusiveMaximum":
        if (typeof value === "number" && node.maximum === undefined) out.maximum = value;
        break;
      case "format":
        if (typeof value === "string" && declaredType && GEMINI_FORMATS[declaredType]?.has(value)) {
          out.format = value;
        }
        break;
      default:
        if (GEMINI_KEYWORDS.has(key)) out[key] = value;
        break;
    }
  }

  // `required` names that no longer resolve to a property would fail validation.
  if (Array.isArray(out.required)) {
    const properties = isSchema(out.properties) ? out.properties : {};
    const kept = (out.required as string[]).filter((name) => name in properties);
    if (kept.length > 0) out.required = kept;
    else delete out.required;
  }

  if (nullable) out.nullable = true;
  return out;
}

/** Rewrite a JSON Schema into Gemini's OpenAPI-subset `Schema`. */
export function toGeminiSchema(schema: Schema): Schema {
  return convert(schema);
}

/**
 * The `parameters` to declare for one Gemini function, or `undefined` when the
 * tool takes no arguments — Gemini rejects an OBJECT schema with no properties,
 * so a parameterless tool must omit the field entirely.
 */
export function toGeminiFunctionParameters(schema: Schema | undefined): Schema | undefined {
  if (!schema) return undefined;
  const converted = toGeminiSchema(schema);
  const properties = converted.properties;
  if (converted.type === "object" && (!isSchema(properties) || Object.keys(properties).length === 0)) {
    return undefined;
  }
  return converted;
}
