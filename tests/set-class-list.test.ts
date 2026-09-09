import { getClassList, setClassList } from "../src/index.ts";

import type * as hast from "hast";
import { toHtml } from "hast-util-to-html";
import { JSDOM } from "jsdom";
import assert from "node:assert";
import test from "node:test";

void test("sets class names on HTML and SVG elements", () => {
  const classNames = Object.freeze(["\tfoo ", "", "bar\nfoo", "\f\r "]);
  for (const tagName of ["div", "svg"]) {
    const element: hast.Element = { type: "element", tagName, children: [] };

    assert.strictEqual(setClassList(element, classNames), undefined);

    assert.deepStrictEqual(element.properties, { className: "foo bar" });

    const domElement = JSDOM.fragment(toHtml(element)).firstElementChild;
    assert.ok(domElement);
    assert.strictEqual(domElement.getAttribute("class"), "foo bar");
    assert.deepStrictEqual([...domElement.classList], ["foo", "bar"]);
    assert.deepStrictEqual(getClassList(element), [...domElement.classList]);
  }
});

void test("replaces existing classes without retaining the input array", () => {
  const element: hast.Element = {
    type: "element",
    tagName: "div",
    properties: { className: ["old"], id: "example" },
    children: [],
  };
  const classNames = ["new"];

  setClassList(element, classNames);
  classNames.push("later");

  assert.strictEqual(toHtml(element), '<div class="new" id="example"></div>');

  setClassList(element, []);

  assert.strictEqual(toHtml(element), '<div class="" id="example"></div>');
  assert.deepStrictEqual(getClassList(element), []);
});

void test("preserves non-ASCII whitespace within class names", () => {
  const element: hast.Element = { type: "element", tagName: "div", children: [] };

  setClassList(element, [" a\u00a0b ", "c\vd", "a\u00a0b"]);

  assert.deepStrictEqual(element.properties, { className: "a\u00a0b c\vd" });
  assert.deepStrictEqual(getClassList(element), ["a\u00a0b", "c\vd"]);
});
