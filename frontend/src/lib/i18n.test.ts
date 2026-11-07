import en from "../locales/en.json";
import el from "../locales/el.json";
import { describe, expect, it } from "vitest";

function keys(value: object, prefix = ""): string[] {
  return Object.entries(value).flatMap(([key, child]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof child === "object" && child !== null
      ? keys(child, path)
      : [path];
  });
}

describe("locale resources", () => {
  it("contain identical keys for both supported languages", () => {
    expect(keys(el).sort()).toEqual(keys(en).sort());
  });
});
