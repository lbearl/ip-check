import { describe, expect, it } from "vitest";
import { chooseFormat } from "../src/negotiate";

const root = (query = "") => new URL(`https://ip.example/${query}`);

describe("chooseFormat", () => {
  it("defaults to text", () => {
    expect(chooseFormat(root(), null)).toBe("text");
    expect(chooseFormat(root(), "")).toBe("text");
    expect(chooseFormat(root(), "*/*")).toBe("text");
  });

  it("returns json when Accept asks for it", () => {
    expect(chooseFormat(root(), "application/json")).toBe("json");
    expect(chooseFormat(root(), "Application/JSON; charset=utf-8")).toBe("json");
    expect(chooseFormat(root(), "text/plain;q=0.5, application/json")).toBe("json");
  });

  it("returns text for browser-style and text Accept headers", () => {
    expect(chooseFormat(root(), "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")).toBe("text");
    expect(chooseFormat(root(), "text/plain")).toBe("text");
    expect(chooseFormat(root(), "text/*")).toBe("text");
  });

  it("respects q-values", () => {
    expect(chooseFormat(root(), "application/json;q=0, text/plain")).toBe("text");
    expect(chooseFormat(root(), "application/json;q=0.2, text/plain;q=0.8")).toBe("text");
    expect(chooseFormat(root(), "application/json, text/plain;q=0.1")).toBe("json");
  });

  it("does not treat other +json types as json", () => {
    expect(chooseFormat(root(), "application/vnd.api+json")).toBe("text");
  });

  it("lets ?type override Accept", () => {
    expect(chooseFormat(root("?type=text"), "application/json")).toBe("text");
    expect(chooseFormat(root("?type=json"), "text/plain")).toBe("json");
    expect(chooseFormat(root("?type=JSON"), null)).toBe("json");
  });

  it("uses the fallback when there is no preference", () => {
    expect(chooseFormat(root(), null, "json")).toBe("json");
    expect(chooseFormat(root(), "*/*", "json")).toBe("json");
    expect(chooseFormat(root(), "text/plain", "json")).toBe("text");
    expect(chooseFormat(root("?type=text"), null, "json")).toBe("text");
  });

  it("ignores unknown ?type values", () => {
    expect(chooseFormat(root("?type=xml"), "application/json")).toBe("json");
    expect(chooseFormat(root("?type=xml"), null)).toBe("text");
  });
});
