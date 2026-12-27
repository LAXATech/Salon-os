import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseServicesFileContent, SAMPLE_SERVICES_CSV } from "../serviceImport.ts";

describe("Service file import edge cases", () => {
  it("parses the bundled sample CSV cleanly", () => {
    const res = parseServicesFileContent(SAMPLE_SERVICES_CSV);
    assert.equal(res.error, undefined);
    assert.equal(res.rows.length, 5);
    assert.equal(res.skipped, 0);
  });

  it("rejects empty, header-only, and malformed JSON files", () => {
    assert.ok(parseServicesFileContent("   \n  ").error);
    assert.ok(parseServicesFileContent("name,category,price").error);
    assert.ok(parseServicesFileContent("{not valid json").error);
    assert.ok(parseServicesFileContent(JSON.stringify({ unrelated: true })).error);
  });

  it("supports BOM prefix, TSV delimiter, and { services: [...] } JSON shape", () => {
    const tsv = "\uFEFFname\tcategory\tprice\tduration\ttax\nBeard Trim\tBeard\t150\t15\t18";
    const tsvRes = parseServicesFileContent(tsv);
    assert.equal(tsvRes.error, undefined);
    assert.equal(tsvRes.rows.length, 1);
    assert.equal(tsvRes.rows[0]?.name, "Beard Trim");

    const wrapped = JSON.stringify({
      services: [null, { name: "Keratin", price: 2500, tax: 180, duration: 2 }],
    });
    const jsonRes = parseServicesFileContent(wrapped);
    assert.equal(jsonRes.skipped, 1);
    assert.equal(jsonRes.rows.length, 1);
    assert.equal(jsonRes.rows[0]?.tax_rate, 100);
    assert.equal(jsonRes.rows[0]?.duration_minutes, 5);
  });

  it("clamps negative prices to 0 and skips short names", () => {
    const csv = "name,price,duration\nA,100,30\nShave,-50,999";
    const res = parseServicesFileContent(csv);
    assert.equal(res.skipped, 1);
    assert.equal(res.rows.length, 1);
    assert.equal(res.rows[0]?.price, 0);
    assert.equal(res.rows[0]?.duration_minutes, 600);
  });
});
