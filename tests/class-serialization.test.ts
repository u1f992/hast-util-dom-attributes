import { setAttribute, setClassList } from "../src/index.ts";

import type * as hast from "hast";
import { toHtml } from "hast-util-to-html";
import { JSDOM } from "jsdom";
import assert from "node:assert";
import test from "node:test";

// hast-util-to-html@9.0.7 serializes class arrays with space-separated-tokens@2.0.2.
// Its stringify() calls .trim(), which removes NBSP, VT, and BOM at either end,
// although these characters are part of class names under HTML's ASCII whitespace rules.
// https://github.com/wooorm/space-separated-tokens/blob/faaabb2a4d24bf5c61cc7125484ca805ad0aae67/index.js#L23-L25
for (const setter of ["setAttribute", "setClassList"]) {
  for (const tagName of ["div", "svg"]) {
    void test(
      `${setter} preserves class-name boundary whitespace when serializing ${tagName}`,
      { todo: "space-separated-tokens@2.0.2: stringify() trims class-name characters" },
      () => {
        const values = [
          "\u00a0foo",
          "foo\u00a0",
          "\u00a0",
          "\vfoo",
          "foo\v",
          "\v",
          "\ufefffoo",
          "foo\ufeff",
          "\ufeff",
        ];
        const serializedValues = values.map((value) => {
          const element: hast.Element = { type: "element", tagName, properties: {}, children: [] };
          element.properties =
            setter === "setAttribute"
              ? setAttribute(element, "class", value)
              : setClassList(element, [value]);

          const domElement = JSDOM.fragment(toHtml(element)).firstElementChild;
          assert.ok(domElement);
          return domElement.getAttribute("class");
        });

        assert.deepStrictEqual(serializedValues, values);
      },
    );
  }
}
