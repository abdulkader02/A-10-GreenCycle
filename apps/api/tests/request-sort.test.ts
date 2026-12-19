import { describe, expect, it } from "vitest";
import { parseSort } from "../src/lib/request.js";

describe("parseSort", () => {
  it("adds _id tie-breaker with same direction (desc)", () => {
    expect(
      parseSort({ sortBy: "createdAt", sortOrder: "desc" }, ["createdAt", "name"], "createdAt", "desc"),
    ).toEqual({ createdAt: -1, _id: -1 });
  });

  it("adds _id tie-breaker with same direction (asc)", () => {
    expect(
      parseSort({ sortBy: "name", sortOrder: "asc" }, ["name", "createdAt"], "createdAt", "desc"),
    ).toEqual({ name: 1, _id: 1 });
  });

  it("returns only _id when sortBy is _id", () => {
    expect(
      parseSort({ sortBy: "_id", sortOrder: "desc" }, ["_id", "createdAt"], "createdAt", "desc"),
    ).toEqual({ _id: -1 });
  });

  it("keeps existing invalid-sortBy validation (throws)", () => {
    expect(() =>
      parseSort({ sortBy: "nope", sortOrder: "desc" }, ["createdAt", "name"], "createdAt", "desc"),
    ).toThrow(/Invalid sortBy/);
  });
});
