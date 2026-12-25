import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { csvCell, escapeHtml } from "../sanitize.ts";

describe("Output sanitization", () => {
  it("escapes HTML special characters including single quotes", () => {
    assert.equal(
      escapeHtml(`<script>alert("x" & 'y')</script>`),
      `&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;`,
    );
  });

  it("neutralizes CSV formula injection prefixes and escapes quotes", () => {
    assert.equal(csvCell("=CMD|' /C calc'!A0"), `"'=CMD|' /C calc'!A0"`);
    assert.equal(csvCell("+1+1"), `"'+1+1"`);
    assert.equal(csvCell("-SUM(A1)"), `"'-SUM(A1)"`);
    assert.equal(csvCell("@foo"), `"'@foo"`);
    assert.equal(csvCell('Hair "Cut"'), `"Hair ""Cut"""`);
  });
});
