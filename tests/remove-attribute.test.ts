import {
  getAttribute,
  hasAttribute,
  removeAttribute,
  type RemoveAttributeOptions,
} from "../src/index.ts";

import type * as hast from "hast";
import { toHtml } from "hast-util-to-html";
import { JSDOM } from "jsdom";
import assert from "node:assert";
import test from "node:test";

const DIV = { type: "element" as const, tagName: "div", children: [] };

void test("returns a new properties record when the attribute is absent", () => {
  for (const element of [
    { ...DIV },
    { ...DIV, properties: undefined },
    { ...DIV, properties: {} },
    { ...DIV, properties: { id: "example" } },
  ] as hast.Element[]) {
    const properties = removeAttribute(element, "missing");
    assert.deepStrictEqual(properties, element.properties ?? {});
    assert.notStrictEqual(properties, element.properties);
  }
});

void test("removes all aliases of HTML attributes using attribute or property names", () => {
  for (const names of [
    ["class", "className", "CLASS"],
    ["for", "htmlFor", "FOR"],
    ["data-foo", "dataFoo", "DataFoo", "datafoo"],
    ["custom-attribute", "CUSTOM-ATTRIBUTE"],
  ]) {
    for (const qualifiedName of names) {
      const element: hast.Element = {
        ...DIV,
        properties: { id: "example", ...Object.fromEntries(names.map((name) => [name, "value"])) },
      };
      const domElement = JSDOM.fragment(toHtml(element)).firstElementChild;
      assert.ok(domElement);
      domElement.removeAttribute(names[0]!);

      element.properties = removeAttribute(element, qualifiedName);

      assert.deepStrictEqual(element.properties, { id: "example" });
      assert.strictEqual(getAttribute(element, qualifiedName), null);
      assert.strictEqual(hasAttribute(element, qualifiedName), false);
      assert.strictEqual(toHtml(element), domElement.outerHTML);
    }
  }
});

void test("preserves unrelated keys, values, and order with readonly input", () => {
  const original = {
    id: "before",
    class: null,
    "data-foo": "first",
    className: undefined,
    dataFoo: "second",
    CLASS: false,
    hidden: true,
    tabIndex: 0,
    title: "",
    accept: ["a", "b"],
    ignored: null,
    unset: undefined,
    disabled: false,
    invalid: NaN,
  };
  const element: Readonly<hast.Element> = Object.freeze({
    ...DIV,
    properties: Object.freeze({ ...original }),
  });

  const properties: hast.Properties = removeAttribute(element, "class");

  assert.deepStrictEqual(properties, {
    id: "before",
    "data-foo": "first",
    dataFoo: "second",
    hidden: true,
    tabIndex: 0,
    title: "",
    accept: ["a", "b"],
    ignored: null,
    unset: undefined,
    disabled: false,
    invalid: NaN,
  });
  assert.deepStrictEqual(
    Object.keys(properties),
    Object.keys(original).filter((name) => !["class", "className", "CLASS"].includes(name)),
  );
  assert.strictEqual(properties.accept, original.accept);
  assert.notStrictEqual(properties, element.properties);
  assert.deepStrictEqual(element.properties, original);
});

void test("preserves distinct data attributes", () => {
  for (const [tagName, firstName, secondName] of [
    ["div", "data--foo", "data-foo"],
    ["div", "data-Ä", "data-ä"],
    ["svg", "data-Foo", "data-foo"],
  ] as const) {
    const element: hast.Element = {
      ...DIV,
      tagName,
      properties: { [firstName]: "first", [secondName]: "second" },
    };

    assert.deepStrictEqual(removeAttribute(element, firstName), { [secondName]: "second" });
    assert.deepStrictEqual(removeAttribute(element, secondName), { [firstName]: "first" });
  }
});

void test("resolves SVG attribute aliases on a standalone svg element", () => {
  for (const names of [
    ["stroke-linecap", "strokeLineCap", "strokeLinecap"],
    ["viewBox", "viewbox"],
    ["xlink:href", "xLinkHref"],
  ]) {
    const element: hast.Element = {
      ...DIV,
      tagName: "svg",
      properties: { id: "example", ...Object.fromEntries(names.map((name) => [name, "value"])) },
    };

    for (const name of names) {
      assert.deepStrictEqual(removeAttribute(element, name), { id: "example" });
    }
  }
});

void test("resolves nested SVG attributes using root and preserves element identity", () => {
  const element: hast.Element = {
    ...DIV,
    tagName: "circle",
    properties: { "stroke-linecap": "round", strokeLineCap: "butt", id: "example" },
  };
  const root: hast.Root = {
    type: "root",
    children: [{ ...DIV, tagName: "svg", children: [element] }],
  };
  const options: Readonly<RemoveAttributeOptions> = { root };
  const domElement = JSDOM.fragment(toHtml(root)).querySelector("circle");
  assert.ok(domElement);
  domElement.removeAttribute("stroke-linecap");

  const unrelatedRoot: hast.Root = { type: "root", children: [] };
  for (const fallbackOptions of [undefined, {}, { root: unrelatedRoot }]) {
    assert.deepStrictEqual(removeAttribute(element, "stroke-linecap", fallbackOptions), {
      strokeLineCap: "butt",
      id: "example",
    });
  }
  const properties = removeAttribute(element, "stroke-linecap", options);
  assert.deepStrictEqual(element.properties, {
    "stroke-linecap": "round",
    strokeLineCap: "butt",
    id: "example",
  });
  element.properties = properties;

  assert.deepStrictEqual(properties, { id: "example" });
  assert.strictEqual(getAttribute(element, "stroke-linecap", options), null);
  assert.strictEqual(toHtml(root), `<svg>${domElement.outerHTML}</svg>`);
});

void test("resolves mixed data property names consistently across repeated removals", () => {
  for (const name of ["datafoo-bar", "dataa-foo", "data_-foo"]) {
    const element: hast.Element = {
      ...DIV,
      properties: { [name]: "first", "data-foo-bar": "second" },
    };
    for (let iteration = 0; iteration < 3; iteration++) {
      assert.deepStrictEqual(removeAttribute(element, name), { "data-foo-bar": "second" });
      assert.deepStrictEqual(removeAttribute(element, "data-foo-bar"), { [name]: "first" });
    }
  }
});
