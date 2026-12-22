import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { applyStockChange, getStockStatus, validateReturnQuantity } from "../inventory.ts";

describe("Inventory rules", () => {
  it("classifies empty, low, and healthy stock", () => {
    assert.equal(getStockStatus(0, 3), "out");
    assert.equal(getStockStatus(3, 3), "low");
    assert.equal(getStockStatus(4, 3), "in");
    assert.equal(getStockStatus(1, 0), "in");
  });

  it("rounds stock to the supported precision and rejects negative results", () => {
    assert.equal(applyStockChange(2.125, 0.125), 2.25);
    assert.throws(() => applyStockChange(1, -1.001), /below zero/);
    assert.throws(() => applyStockChange(1, 0), /non-zero/);
  });

  it("prevents returns beyond the unreturned purchase quantity", () => {
    validateReturnQuantity(10, 4, 6);
    assert.throws(() => validateReturnQuantity(10, 4, 6.001), /exceeds/);
    assert.throws(() => validateReturnQuantity(10, 0, 0), /greater than zero/);
  });
});
