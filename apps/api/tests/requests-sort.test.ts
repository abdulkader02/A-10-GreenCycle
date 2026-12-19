import { describe, expect, it } from "vitest";
import { buildRequestListSort } from "../src/modules/requests/requests.service.js";

describe("buildRequestListSort", () => {
  it("adds _id tie-breaker with same direction (desc)", () => {
    expect(buildRequestListSort("createdAt", "desc")).toEqual({ createdAt: -1, _id: -1 });
  });

  it("adds _id tie-breaker with same direction (asc)", () => {
    expect(buildRequestListSort("createdAt", "asc")).toEqual({ createdAt: 1, _id: 1 });
  });

  it("returns only _id when sortBy is _id", () => {
    expect(buildRequestListSort("_id", "desc")).toEqual({ _id: -1 });
  });
});
