import { describe, expect, it } from "vitest";

import { groupSpecTokens, matchesPrice, matchesSpecs, parsePrice, specToken, toggleValue } from "./filters";

describe("filters", () => {
  it("toggles a value in a list", () => {
    expect(toggleValue(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleValue(["a", "b"], "a")).toEqual(["b"]);
  });

  it("parses price inputs", () => {
    expect(parsePrice("15 000")).toBe(15000);
    expect(parsePrice("")).toBeUndefined();
    expect(parsePrice("0")).toBeUndefined();
    expect(parsePrice("abc")).toBeUndefined();
  });

  it("groups spec tokens by key and skips malformed ones", () => {
    expect([...groupSpecTokens(["socket:AM5", "socket:AM4", "form_factor:ATX", "bad", ":x", "y:"])]).toEqual([
      ["socket", ["AM5", "AM4"]],
      ["form_factor", ["ATX"]],
    ]);
    expect(specToken("socket", "AM5")).toBe("socket:AM5");
  });

  it("matches specs like the catalogue: OR inside a key, AND between keys", () => {
    const specs = { socket: "AM5", cores: 6, igpu: true, mem_type: ["DDR5"], tdp: 65.5 };
    expect(matchesSpecs(specs, [])).toBe(true);
    expect(matchesSpecs(specs, ["socket:AM4", "socket:AM5"])).toBe(true);
    expect(matchesSpecs(specs, ["socket:AM5", "cores:8"])).toBe(false);
    expect(matchesSpecs(specs, ["cores:6", "igpu:True", "mem_type:DDR5", "tdp:65.5"])).toBe(true);
    expect(matchesSpecs(specs, ["mem_type:DDR4"])).toBe(false);
    expect(matchesSpecs(specs, ["missing:1"])).toBe(false);
    // a string spec is compared as text, not as a number
    expect(matchesSpecs({ speed: "6000" }, ["speed:6000.0"])).toBe(false);
    expect(matchesSpecs({ speed: 6000 }, ["speed:6000.0"])).toBe(true);
  });

  it("matches a price range; a part without a price only passes when no range is set", () => {
    expect(matchesPrice(null, undefined, undefined)).toBe(true);
    expect(matchesPrice(null, 1, undefined)).toBe(false);
    expect(matchesPrice(15000, 10000, 20000)).toBe(true);
    expect(matchesPrice(15000, 16000, undefined)).toBe(false);
    expect(matchesPrice(15000, undefined, 15000)).toBe(true);
  });
});
