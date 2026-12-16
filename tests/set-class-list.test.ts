import { getClassList, setClassList } from "../src/index.ts";

import type * as hast from "hast";
import { matches } from "hast-util-select";
import { toHtml } from "hast-util-to-html";
import { JSDOM } from "jsdom";
import assert from "node:assert";
import test from "node:test";

void test("sets class names on HTML and SVG elements", () => {
  const classNames = Object.freeze(["\tfoo ", "", "bar\nfoo", "\f\r "]);
  for (const tagName of ["div", "svg"]) {
    const element: hast.Element = { type: "element", tagName, properties: {}, children: [] };

    element.properties = setClassList(element, classNames);

    assert.deepStrictEqual(element.properties, { className: ["foo", "bar"] });
    assert.strictEqual(matches(".foo.bar", element), true);
    assert.strictEqual(matches(".fo", element), false);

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

  element.properties = setClassList(element, classNames);
  classNames.push("later");

  assert.deepStrictEqual(element.properties, { className: ["new"], id: "example" });
  assert.strictEqual(toHtml(element), '<div class="new" id="example"></div>');

  element.properties = setClassList(element, []);

  assert.deepStrictEqual(element.properties, { className: [], id: "example" });
  assert.strictEqual(toHtml(element), '<div class="" id="example"></div>');
  assert.deepStrictEqual(getClassList(element), []);
});

void test("preserves non-ASCII whitespace within class names", () => {
  const element: hast.Element = { type: "element", tagName: "div", properties: {}, children: [] };

  element.properties = setClassList(element, [" a\u00a0b ", "c\vd", "a\u00a0b"]);

  assert.deepStrictEqual(element.properties, { className: ["a\u00a0b", "c\vd"] });
  assert.deepStrictEqual(getClassList(element), ["a\u00a0b", "c\vd"]);
});

void test("preserves unrelated SVG properties when setting class names with root", () => {
  const element: hast.Element = {
    type: "element",
    tagName: "g",
    properties: { viewBox: "0 0 10 10", "stroke-linecap": "round", class: "old" },
    children: [],
  };
  const root: hast.Root = {
    type: "root",
    children: [{ type: "element", tagName: "svg", properties: {}, children: [element] }],
  };
  const properties = setClassList(element, ["new"], { root });
  assert.deepStrictEqual(properties, {
    viewBox: "0 0 10 10",
    "stroke-linecap": "round",
    className: ["new"],
  });
  assert.deepStrictEqual(element.properties, {
    viewBox: "0 0 10 10",
    "stroke-linecap": "round",
    class: "old",
  });
  element.properties = properties;
  assert.strictEqual(matches(".new", element), true);
  assert.strictEqual(matches(".ne", element), false);
  assert.deepStrictEqual(getClassList(element, { root }), ["new"]);
  assert.strictEqual(
    toHtml(root),
    '<svg><g viewBox="0 0 10 10" stroke-linecap="round" class="new"></g></svg>',
  );
});
