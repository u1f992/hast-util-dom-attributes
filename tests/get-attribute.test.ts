import { getAttribute, hasAttribute, type GetAttributeOptions } from "../src/index.ts";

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

function assertAttributeMatchesDom(
  element: Readonly<hast.Element>,
  qualifiedName: string,
  expected: string | null,
  options?: Readonly<GetAttributeOptions>,
  selector?: string,
) {
  const fragment = JSDOM.fragment(toHtml(options?.root ?? element));
  const domElement = selector ? fragment.querySelector(selector) : fragment.firstElementChild;
  assert.ok(domElement);
  const domAttribute = domElement.getAttribute(qualifiedName);
  assert.strictEqual(domAttribute, expected);
  assert.strictEqual(getAttribute(element, qualifiedName, options), domAttribute);
  assert.strictEqual(
    hasAttribute(element, qualifiedName, options),
    domElement.hasAttribute(qualifiedName),
  );
}

void test('does not contain "foo" => null', () => {
  const e = { ...DIV, properties: {} };
  assertAttributeMatchesDom(e, "foo", null);
});

void test('true => ""', () => {
  const e = { ...DIV, properties: { foo: true } };
  assertAttributeMatchesDom(e, "foo", "");
});

void test("false => null", () => {
  const e = { ...DIV, properties: { foo: false } };
  assertAttributeMatchesDom(e, "foo", null);
});

void test('42 => "42"', () => {
  const e = { ...DIV, properties: { foo: 42 } };
  assertAttributeMatchesDom(e, "foo", "42");
});

void test('0 => "0"', () => {
  const e = { ...DIV, properties: { foo: 0 } };
  assertAttributeMatchesDom(e, "foo", "0");
});

void test('"bar" => "bar"', () => {
  const e = { ...DIV, properties: { foo: "bar" } };
  assertAttributeMatchesDom(e, "foo", "bar");
});

void test('"" => ""', () => {
  const e = { ...DIV, properties: { foo: "" } };
  assertAttributeMatchesDom(e, "foo", "");
});

void test('[42, "bar"] => "42 bar"', () => {
  const e = { ...DIV, properties: { foo: [42, "bar"] } };
  assertAttributeMatchesDom(e, "foo", "42 bar");
});

void test('[] => ""', () => {
  const e = { ...DIV, properties: { foo: [] } };
  assertAttributeMatchesDom(e, "foo", "");
});

void test("null => null", () => {
  const e = { ...DIV, properties: { foo: null } };
  assertAttributeMatchesDom(e, "foo", null);
});

void test("undefined => null", () => {
  const e = { ...DIV, properties: { foo: undefined } };
  assertAttributeMatchesDom(e, "foo", null);
});

void test("NaN => null", () => {
  const e = { ...DIV, properties: { foo: NaN } };
  assertAttributeMatchesDom(e, "foo", null);
});

void test("string value for a boolean attribute => the string", () => {
  const e = {
    ...DIV,
    tagName: "input" as const,
    properties: { disabled: "false" },
  };
  assertAttributeMatchesDom(e, "disabled", "false");
});

void test('attribute name as a boolean value => ""', () => {
  const e = {
    ...DIV,
    tagName: "input" as const,
    properties: { disabled: "disabled" },
  };
  assertAttributeMatchesDom(e, "disabled", "");
});

void test('attribute name as an overloaded boolean value => ""', () => {
  const e = {
    ...DIV,
    tagName: "a" as const,
    properties: { download: "download" },
  };
  assertAttributeMatchesDom(e, "download", "");
});

void test("SVG attribute name mapping", () => {
  const e = {
    ...DIV,
    tagName: "svg" as const,
    properties: { strokeLinecap: "round" },
  };
  assertAttributeMatchesDom(e, "stroke-linecap", "round");
});

void test("SVG descendant attribute name mapping with root", () => {
  const circle = {
    ...DIV,
    tagName: "circle" as const,
    properties: { strokeLinecap: "round" },
  };
  const root = {
    type: "root" as const,
    children: [
      {
        ...DIV,
        tagName: "svg" as const,
        properties: {},
        children: [circle],
      },
    ],
  };
  const unrelatedRoot = { type: "root" as const, children: [] };

  assert.strictEqual(getAttribute(circle, "stroke-linecap"), null);
  assert.strictEqual(hasAttribute(circle, "stroke-linecap"), false);
  assertAttributeMatchesDom(circle, "stroke-linecap", "round", { root }, "circle");
  assert.strictEqual(getAttribute(circle, "stroke-linecap", { root: unrelatedRoot }), null);
  assert.strictEqual(hasAttribute(circle, "stroke-linecap", { root: unrelatedRoot }), false);
});

void test("SVG HTML integration points contain HTML and nested SVG", () => {
  for (const tagName of ["foreignObject", "desc", "title"]) {
    const label: hast.Element = { ...DIV, tagName: "label", properties: { htmlFor: ["input"] } };
    const circle: hast.Element = {
      ...DIV,
      tagName: "circle",
      properties: { strokeLinecap: "round" },
    };
    const integrationPoint: hast.Element = {
      ...DIV,
      tagName,
      properties: { strokeLinecap: "butt" },
      children: [
        {
          ...DIV,
          properties: {},
          children: [label, { ...DIV, tagName: "svg", properties: {}, children: [circle] }],
        },
      ],
    };
    const path: hast.Element = { ...DIV, tagName: "path", properties: { strokeLinecap: "square" } };
    const root: hast.Root = {
      type: "root",
      children: [{ ...DIV, tagName: "svg", properties: {}, children: [integrationPoint, path] }],
    };

    assertAttributeMatchesDom(integrationPoint, "stroke-linecap", "butt", { root }, tagName);
    assertAttributeMatchesDom(label, "for", "input", { root }, "label");
    assertAttributeMatchesDom(circle, "stroke-linecap", "round", { root }, "circle");
    assertAttributeMatchesDom(path, "stroke-linecap", "square", { root }, "path");
  }
});

void test("class => className mapping", () => {
  assertAttributeMatchesDom({ ...DIV, properties: { className: ["a"] } }, "class", "a");
  assertAttributeMatchesDom({ ...DIV, properties: { className: ["a b"] } }, "class", "a b");
  assertAttributeMatchesDom({ ...DIV, properties: { className: ["a", "b"] } }, "class", "a b");
});

void test("comma-separated attribute such as accept", () => {
  assertAttributeMatchesDom({ ...DIV, properties: { accept: ["a"] } }, "accept", "a");
  assertAttributeMatchesDom({ ...DIV, properties: { accept: ["a b"] } }, "accept", "a b");
  assertAttributeMatchesDom({ ...DIV, properties: { accept: ["a", "b"] } }, "accept", "a, b");
});

void test("empty items in a comma-separated attribute", () => {
  assertAttributeMatchesDom({ ...DIV, properties: { accept: [] } }, "accept", "");
  assertAttributeMatchesDom({ ...DIV, properties: { accept: [""] } }, "accept", ",");
  assertAttributeMatchesDom({ ...DIV, properties: { accept: ["", ""] } }, "accept", ", ,");
  assertAttributeMatchesDom({ ...DIV, properties: { accept: ["", "a"] } }, "accept", ", a");
  assertAttributeMatchesDom({ ...DIV, properties: { accept: ["a", "", "b"] } }, "accept", "a, , b");
  assertAttributeMatchesDom({ ...DIV, properties: { accept: ["a", ""] } }, "accept", "a, ,");
});

// hast-util-to-html@9.0.7 serializes arrays of comma-separated attributes with comma-separated-tokens@2.0.3.
// Its stringify() calls .trim(), which removes NBSP, VT, and BOM at either end,
// although HTML excludes only surrounding ASCII whitespace from comma-separated tokens.
// https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#comma-separated-tokens
// https://github.com/wooorm/comma-separated-tokens/blob/1c089f821008a95b4c001b5c288fa705506ea784/index.js#L67-L73
void test(
  "serialization preserves boundary whitespace of comma-separated tokens",
  { todo: "comma-separated-tokens@2.0.3: stringify() trims token characters" },
  () => {
    const values = ["\u00a0", "\v", "\ufeff"].flatMap((whitespace) => [
      `${whitespace}foo`,
      `foo${whitespace}`,
      whitespace,
    ]);
    const serializedValues = values.map((value) => {
      const element: hast.Element = {
        ...DIV,
        tagName: "input",
        properties: { accept: [value] },
      };
      assert.strictEqual(getAttribute(element, "accept"), value);
      const domElement = JSDOM.fragment(toHtml(element)).firstElementChild;
      assert.ok(domElement);
      return domElement.getAttribute("accept");
    });

    assert.deepStrictEqual(serializedValues, values);
  },
);

void test('toHtml also accept "data-foo"', () => {
  assertAttributeMatchesDom({ ...DIV, properties: { dataFoo: "a" } }, "data-foo", "a");
  assertAttributeMatchesDom({ ...DIV, properties: { "data-foo": "a" } }, "data-foo", "a");
  // the “first-come-first-served” approach matches the original DOM API behavior.
  assertAttributeMatchesDom(
    { ...DIV, properties: { dataFoo: "a", "data-foo": "b" } },
    "data-foo",
    "a",
  );
  assertAttributeMatchesDom(
    { ...DIV, properties: { "data-foo": "b", dataFoo: "a" } },
    "data-foo",
    "b",
  );
  assertAttributeMatchesDom(
    { ...DIV, properties: { dataFoo: null, "data-foo": "b" } },
    "data-foo",
    "b",
  );
});
