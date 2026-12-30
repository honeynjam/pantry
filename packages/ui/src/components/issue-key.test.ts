import { expect, test } from "vitest";
import { keyColumn } from "./issue-key";

const column = (keys: string[]) => (keyColumn(keys) as Record<string, string>)["--key-column"];

test("the key column fits the longest key of every space", () => {
  expect(column(["PAN-9", "PAN-1024", "SHELF-260", "PAN-998"])).toBe('"PAN-0000\\a SHELF-000"');
});

test("the key column stays the same while no key gets longer", () => {
  expect(column(["SHELF-12", "PAN-7"])).toBe(column(["PAN-3", "SHELF-98", "SHELF-5"]));
});

test("space keys work too, and an empty list has nothing to fit", () => {
  expect(column(["PAN", "SHELF", "A1"])).toBe('"A1\\a PAN\\a SHELF"');
  expect(column([])).toBe('""');
});
