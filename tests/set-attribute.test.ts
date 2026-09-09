import { setAttribute, type SetAttributeOptions } from "../src/index.ts";

import type * as hast from "hast";
import { toHtml } from "hast-util-to-html";
import { JSDOM } from "jsdom";
import assert from "node:assert";
import test from "node:test";

const DIV = {
  type: "element" as const,
  tagName: "div" as const,
  children: [] as hast.ElementContent[],
};

void test("initializes missing or undefined properties", () => {
  for (const element of [{ ...DIV }, { ...DIV, properties: undefined }] as hast.Element[]) {
    element.properties = setAttribute(element, "class", "example");
    assert.deepStrictEqual(element.properties, { className: "example" });
    assert.strictEqual(toHtml(element), '<div class="example"></div>');
  }
});

void test("overwrites a resolved property while preserving other properties", () => {
  const properties = { className: "old", id: "example" };
  const element: hast.Element = { ...DIV, properties };

  element.properties = setAttribute(element, "CLASS", "new");

  assert.notStrictEqual(element.properties, properties);
  assert.deepStrictEqual(properties, { className: "old", id: "example" });
  assert.deepStrictEqual(element.properties, { className: "new", id: "example" });
});

void test("resolves HTML, data, and unknown attribute names", () => {
  const element: hast.Element = { ...DIV };

  element.properties = setAttribute(element, "for", "input");
  element.properties = setAttribute(element, "data-foo-bar", "data");
  element.properties = setAttribute(element, "custom-attribute", "custom");

  assert.deepStrictEqual(element.properties, {
    htmlFor: "input",
    dataFooBar: "data",
    "custom-attribute": "custom",
  });
});

void test("normalizes data attribute and property names to the same key", () => {
  for (const [firstName, secondName] of [
    ["dataFoo", "data-foo"],
    ["data-foo", "dataFoo"],
  ] as const) {
    const element: hast.Element = { ...DIV };

    element.properties = setAttribute(element, firstName, "old");
    element.properties = setAttribute(element, secondName, "new");

    assert.deepStrictEqual(element.properties, { dataFoo: "new" });
    assert.strictEqual(toHtml(element), '<div data-foo="new"></div>');
    const domElement = JSDOM.fragment(toHtml(element)).firstElementChild;
    assert.ok(domElement);
    assert.strictEqual(domElement.getAttribute("data-foo"), "new");
  }
});

void test("resolves SVG attributes on a standalone svg element", () => {
  const element: hast.Element = { ...DIV, tagName: "svg" };

  element.properties = setAttribute(element, "stroke-linecap", "round");
  element.properties = setAttribute(element, "viewBox", "0 0 10 10");
  element.properties = setAttribute(element, "xlink:href", "#example");

  assert.deepStrictEqual(element.properties, {
    strokeLineCap: "round",
    viewBox: "0 0 10 10",
    xLinkHref: "#example",
  });
});

void test("resolves a nested SVG descendant using root and element identity", () => {
  const circle: hast.Element = { ...DIV, tagName: "circle" };
  const unrelatedCircle: hast.Element = { ...circle };
  const root: hast.Root = {
    type: "root",
    children: [
      unrelatedCircle,
      { type: "text", value: " " },
      {
        ...DIV,
        children: [
          { ...DIV, tagName: "svg", children: [{ ...DIV, tagName: "g", children: [circle] }] },
        ],
      },
    ],
  };
  const options: Readonly<SetAttributeOptions> = { root };

  circle.properties = setAttribute(circle, "stroke-linecap", "round", options);

  assert.deepStrictEqual(circle.properties, { strokeLineCap: "round" });
  assert.strictEqual(unrelatedCircle.properties, undefined);
  assert.strictEqual(
    toHtml(root),
    '<circle></circle> <div><svg><g><circle stroke-linecap="round"></circle></g></svg></div>',
  );
});

void test("keeps HTML siblings in HTML context after traversing SVG", () => {
  const element: hast.Element = { ...DIV };
  const root: hast.Root = {
    type: "root",
    children: [{ ...DIV, tagName: "svg" }, element],
  };

  element.properties = setAttribute(element, "stroke-linecap", "round", { root });

  assert.deepStrictEqual(element.properties, { "stroke-linecap": "round" });
});

void test("finds SVG descendants inside HTML template content", () => {
  const circle: hast.Element = { ...DIV, tagName: "circle" };
  const root: hast.Root = {
    type: "root",
    children: [
      {
        ...DIV,
        tagName: "template",
        content: {
          type: "root",
          children: [{ ...DIV, tagName: "svg", children: [circle] }],
        },
      },
    ],
  };

  circle.properties = setAttribute(circle, "stroke-linecap", "round", { root });

  assert.deepStrictEqual(circle.properties, { strokeLineCap: "round" });
  assert.strictEqual(
    toHtml(root),
    '<template><svg><circle stroke-linecap="round"></circle></svg></template>',
  );
});

void test("falls back to the element tag name without a containing root", () => {
  const unrelatedRoot: hast.Root = { type: "root", children: [] };
  for (const options of [undefined, {}, { root: unrelatedRoot }]) {
    const circle: hast.Element = { ...DIV, tagName: "circle" };
    const svg: hast.Element = { ...DIV, tagName: "svg" };

    circle.properties = setAttribute(circle, "stroke-linecap", "round", options);
    svg.properties = setAttribute(svg, "stroke-linecap", "round", options);

    assert.deepStrictEqual(circle.properties, { "stroke-linecap": "round" });
    assert.deepStrictEqual(svg.properties, { strokeLineCap: "round" });
  }
});
