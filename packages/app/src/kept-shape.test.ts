import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { expect, it } from "vitest";
import { KEPT_SHAPE } from "./last-visit";

/**
 * What a device keeps is read by the next release too (last-visit.ts), which then draws it. That only works while both
 * mean the same thing, so the shape of every kept query is written down in kept-shape.json, next to its number.
 */
const here = dirname(fileURLToPath(import.meta.url));
const file = join(here, "kept-shape.json");
const WRITE = "pnpm --filter @pantry/app kept-shape";

type Shape = string | [Shape] | { [field: string]: Shape } | { oneOf: Shape[] };

/** So it reads in JSON. */
const quoted = (text: string) => text.replaceAll('"', "'");

/** A type written out in full, whatever its parts are called: renaming a type changes nothing, a new field does. */
function shapeOf(type: ts.Type, checker: ts.TypeChecker, optional = false): Shape {
  const table = type.isIntersection() && type.getProperty("__tableName");
  if (table) return `Id<${quoted(checker.typeToString(checker.getTypeOfSymbol(table)))}>`;
  if (type.isUnion()) {
    const parts = type.types
      .filter((part) => !(optional && part.flags & ts.TypeFlags.Undefined))
      .map((part) => shapeOf(part, checker));
    const names = new Set(parts.filter((part) => typeof part === "string"));
    if (names.has("true") && names.has("false")) {
      names.delete("true");
      names.delete("false");
      names.add("boolean");
    }
    const others = parts.filter((part) => typeof part !== "string");
    const all = [...names, ...others].map((part) => [JSON.stringify(part), part] as const);
    const sorted = all.sort(([a], [b]) => (a < b ? -1 : 1)).map(([, part]) => part);
    return others.length > 0 ? { oneOf: sorted } : sorted.join(" | ");
  }
  if (checker.isArrayType(type))
    return [shapeOf(checker.getTypeArguments(type as ts.TypeReference)[0]!, checker)];
  if (type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) {
    const fields = checker.getPropertiesOfType(type).map((field) => {
      const optional = (field.flags & ts.SymbolFlags.Optional) !== 0;
      const value = shapeOf(checker.getTypeOfSymbol(field), checker, optional);
      return [field.name + (optional ? "?" : ""), value] as const;
    });
    for (const { keyType, type: value } of checker.getIndexInfosOfType(type))
      fields.push([`[${checker.typeToString(keyType)}]`, shapeOf(value, checker)]);
    return Object.fromEntries(fields.sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  return quoted(checker.typeToString(type));
}

function keptShapes(): Shape {
  const config = ts.getParsedCommandLineOfConfigFile(
    join(here, "../tsconfig.json"),
    { noEmit: true },
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
  )!;
  const source = join(here, "use-kept-query.ts");
  const program = ts.createProgram([source], config.options);
  const checker = program.getTypeChecker();
  const exported = checker.getExportsOfModule(
    checker.getSymbolAtLocation(program.getSourceFile(source)!)!,
  );
  return shapeOf(
    checker.getDeclaredTypeOfSymbol(exported.find((symbol) => symbol.name === "Kept")!),
    checker,
  );
}

it("raises KEPT_SHAPE when what devices keep changes shape", { timeout: 60_000 }, () => {
  const now = keptShapes();
  const written = JSON.parse(readFileSync(file, "utf8")) as { number: number; shapes: Shape };
  if (process.env.WRITE_KEPT_SHAPE && KEPT_SHAPE > written.number) {
    writeFileSync(file, `${JSON.stringify({ number: KEPT_SHAPE, shapes: now }, null, 2)}\n`);
    return;
  }
  expect(
    now,
    `A query in use-kept-query.ts returns something else now, and devices still have the old copies. ` +
      `Raise KEPT_SHAPE in src/last-visit.ts to ${written.number + 1}, then run: ${WRITE}`,
  ).toEqual(written.shapes);
  expect(KEPT_SHAPE, `Write the new number down: ${WRITE}`).toBe(written.number);
});
