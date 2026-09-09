import {
  getAttribute,
  getClassList,
  normalizeAttributes,
  setAttribute,
  setClassList,
  type NormalizeAttributesOptions,
} from "../src/index.ts";

import type * as hast from "hast";
import { toHtml } from "hast-util-to-html";
import { JSDOM } from "jsdom";
import assert from "node:assert";
import test from "node:test";

const DIV = { type: "element" as const, tagName: "div", children: [] };

void test("normalizes external attribute names before subsequent writes", () => {
  const element = { ...DIV, properties: { class: "old", "data-foo": "old", for: "input" } };

  const normalized = normalizeAttributes(element);
  assert.deepStrictEqual(normalized.properties, {
    className: "old",
    dataFoo: "old",
    htmlFor: "input",
  });
  setClassList(normalized, ["new"]);
  setAttribute(normalized, "data-foo", "new");

  assert.deepStrictEqual(getClassList(normalized), ["new"]);
  assert.strictEqual(toHtml(normalized), '<div class="new" data-foo="new" for="input"></div>');
});

void test("keeps the first serialized value among aliases", () => {
  for (const properties of [
    { class: "first", className: "second", "data-foo": "one", dataFoo: "two" },
    { className: "first", class: "second", dataFoo: "one", "data-foo": "two" },
    { class: null, className: ["first"], "data-foo": false, dataFoo: "one" },
    { class: "", className: "second", "data-foo": 0, dataFoo: "two" },
  ]) {
    const element: hast.Element = { ...DIV, properties };
    const dom = JSDOM.fragment(toHtml(element)).firstElementChild;
    assert.ok(dom);
    const expected = [getAttribute(element, "class"), getAttribute(element, "data-foo")];

    const normalized = normalizeAttributes(element);

    assert.deepStrictEqual(Object.keys(normalized.properties ?? {}), ["className", "dataFoo"]);
    assert.deepStrictEqual(
      [getAttribute(normalized, "class"), getAttribute(normalized, "data-foo")],
      expected,
    );
    const normalizedDom = JSDOM.fragment(toHtml(normalized)).firstElementChild;
    assert.ok(normalizedDom);
    assert.strictEqual(normalizedDom.getAttribute("class"), dom.getAttribute("class"));
    assert.strictEqual(normalizedDom.getAttribute("data-foo"), dom.getAttribute("data-foo"));
  }
});

void test("preserves value types and serialization and is idempotent", () => {
  const element: hast.Element = {
    ...DIV,
    properties: { hidden: true, download: true, class: ["b", "a"], tabindex: 0, title: "" },
  };
  const before = toHtml(element);

  const normalized = normalizeAttributes(element);

  assert.deepStrictEqual(normalized.properties, {
    hidden: true,
    download: true,
    className: ["b", "a"],
    tabIndex: 0,
    title: "",
  });
  assert.strictEqual(toHtml(normalized), before);
  assert.deepStrictEqual(normalizeAttributes(normalized), normalized);
});

void test("removes omitted values and initializes missing properties", () => {
  for (const properties of [
    undefined,
    {},
    { class: null, title: undefined, hidden: false, tabindex: NaN },
  ]) {
    const element: hast.Element = { ...DIV, properties };
    const normalized = normalizeAttributes(element);
    assert.deepStrictEqual(normalized.properties, {});
  }
});

void test("normalizes HTML attribute casing including unknown names", () => {
  const element = {
    ...DIV,
    properties: { CLASS: "first", className: "second", CUSTOM: "first", custom: "second" },
  };
  const normalized = normalizeAttributes(element);
  assert.deepStrictEqual(normalized.properties, { className: "first", custom: "first" });
});

void test("uses root context for nested SVG attributes", () => {
  const element: hast.Element = {
    ...DIV,
    tagName: "g",
    properties: { "stroke-linecap": "round", "xlink:href": "#a", viewBox: "0 0 10 10" },
  };
  const root: hast.Root = {
    type: "root",
    children: [{ ...DIV, tagName: "svg", children: [element] }],
  };
  const options: Readonly<NormalizeAttributesOptions> = { root };
  const before = toHtml(root);

  const normalized = normalizeAttributes(element, options);

  assert.deepStrictEqual(normalized.properties, {
    strokeLineCap: "round",
    xLinkHref: "#a",
    viewBox: "0 0 10 10",
  });
  assert.strictEqual(toHtml(root), before);
  assert.strictEqual(toHtml(normalized, { space: "svg" }), toHtml(element, { space: "svg" }));
  assert.notStrictEqual(normalized, element);
});

void test("returns a shallow copy with independent properties without changing readonly input", () => {
  const element: Readonly<hast.Element> = Object.freeze({
    ...DIV,
    properties: Object.freeze({ class: "old", "data-foo": "original" }),
    data: { marker: true },
    position: { start: { line: 1, column: 1, offset: 0 }, end: { line: 1, column: 8, offset: 7 } },
  });
  const normalized = normalizeAttributes(element);
  assert.notStrictEqual(normalized, element);
  assert.notStrictEqual(normalized.properties, element.properties);
  assert.strictEqual(normalized.children, element.children);
  assert.strictEqual(normalized.data, element.data);
  assert.strictEqual(normalized.position, element.position);

  setClassList(normalized, ["new"]);
  setAttribute(normalized, "data-foo", "changed");

  assert.deepStrictEqual(element.properties, { class: "old", "data-foo": "original" });
  assert.deepStrictEqual(normalized.properties, { className: "new", dataFoo: "changed" });
});
