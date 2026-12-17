import {
  getAttribute,
  hasAttribute,
  isValidAttributeLocalName,
  setAttribute,
  setClassList,
  type SetAttributeOptions,
} from "../src/index.ts";

import type * as hast from "hast";
import { matches, selectAll } from "hast-util-select";
import { toHtml } from "hast-util-to-html";
import { JSDOM } from "jsdom";
import assert from "node:assert";
import test from "node:test";

const DIV = {
  type: "element" as const,
  tagName: "div" as const,
  properties: {},
  children: [] as hast.ElementContent[],
};

void test("throws for the same invalid attribute names as the DOM", () => {
  const thrownName = (callback: () => unknown) => {
    try {
      callback();
      return null;
    } catch (error) {
      return (error as DOMException).name;
    }
  };
  const element: hast.Element = { ...DIV };
  const domElement = JSDOM.fragment(toHtml(element)).firstElementChild;
  assert.ok(domElement);

  const characters = Array.from({ length: 0x100 }, (_, code) => String.fromCharCode(code));
  for (const qualifiedName of [
    "",
    ...characters.flatMap((character) => [character, `a${character}`, `${character}a`]),
  ]) {
    const domThrownName = thrownName(() => domElement.setAttribute(qualifiedName, ""));
    assert.strictEqual(
      thrownName(() => setAttribute(element, qualifiedName, "")),
      domThrownName,
      JSON.stringify(qualifiedName),
    );
    assert.strictEqual(
      isValidAttributeLocalName(qualifiedName),
      domThrownName === null,
      JSON.stringify(qualifiedName),
    );
  }

  assert.throws(
    () => setAttribute(element, "a b", ""),
    (error) => error instanceof DOMException && error.name === "InvalidCharacterError",
  );
});

void test("overwrites a resolved property while preserving other properties", () => {
  const properties = { className: ["old"], id: "example" };
  const element: hast.Element = { ...DIV, properties };

  element.properties = setAttribute(element, "CLASS", "new");

  assert.notStrictEqual(element.properties, properties);
  assert.deepStrictEqual(properties, { className: ["old"], id: "example" });
  assert.deepStrictEqual(element.properties, { className: ["new"], id: "example" });
});

void test("stores class aliases as arrays for HTML and SVG class selectors", () => {
  for (const tagName of ["div", "svg", "g"]) {
    for (const qualifiedName of ["class", "className", "CLASS"]) {
      const element: hast.Element = {
        ...DIV,
        tagName,
        properties: { class: "old", className: ["previous"], id: "example" },
      };
      const root: hast.Root = {
        type: "root",
        children:
          tagName === "g"
            ? [{ ...DIV, tagName: "svg", properties: {}, children: [element] }]
            : [element],
      };

      element.properties = setAttribute(element, qualifiedName, "foo bar", { root });

      assert.deepStrictEqual(element.properties, { className: ["foo", "bar"], id: "example" });
      assert.deepStrictEqual(selectAll(".foo.bar", root), [element]);
      assert.deepStrictEqual(selectAll(".fo", root), []);
      assert.deepStrictEqual(selectAll(".old, .previous", root), []);
      assert.strictEqual(getAttribute(element, "class", { root }), "foo bar");
    }
  }
});

void test("splits class names on ASCII whitespace and preserves token order and duplicates", () => {
  const element: hast.Element = { ...DIV };

  element.properties = setAttribute(element, "class", "\tfoo\nbar\ffoo\r a\u00a0b c\vd ");

  assert.deepStrictEqual(element.properties, {
    className: ["foo", "bar", "foo", "a\u00a0b", "c\vd"],
  });
  assert.strictEqual(getAttribute(element, "class"), "foo bar foo a\u00a0b c\vd");
  assert.strictEqual(matches(".foo.bar", element), true);
  assert.strictEqual(matches(".a", element), false);
  assert.strictEqual(matches(".c", element), false);
});

void test("keeps an empty class attribute as an empty array", () => {
  for (const value of ["", "\t\n\f\r "]) {
    const element: hast.Element = { ...DIV, properties: { className: ["old"] } };

    element.properties = setAttribute(element, "class", value);

    assert.deepStrictEqual(element.properties, { className: [] });
    assert.strictEqual(getAttribute(element, "class"), "");
    assert.strictEqual(toHtml(element), '<div class=""></div>');
    assert.strictEqual(matches(".old", element), false);
  }
});

void test("preserves class-name boundary whitespace in both setters", () => {
  for (const tagName of ["div", "svg"]) {
    const element: hast.Element = { ...DIV, tagName };
    const domElement = JSDOM.fragment(toHtml(element)).firstElementChild;
    assert.ok(domElement);

    for (const whitespace of ["\v", "\u00a0", "\u2003", "\u2028", "\u2029", "\ufeff"]) {
      for (const value of [`${whitespace}foo`, `foo${whitespace}`, whitespace]) {
        domElement.setAttribute("class", value);

        for (const properties of [
          setAttribute(element, "class", value),
          setClassList(element, [value]),
        ]) {
          const updated = { ...element, properties };

          assert.deepStrictEqual(properties.className, [...domElement.classList]);
          assert.strictEqual(getAttribute(updated, "class"), domElement.getAttribute("class"));
          assert.strictEqual(matches(".foo", updated), domElement.matches(".foo"));
        }
      }
    }
  }
});

void test("sets boolean attributes to an empty string like the DOM", () => {
  for (const qualifiedName of ["disabled", "DISABLED", "readonly", "download", "hidden"]) {
    const element: hast.Element = { ...DIV, tagName: "input" };
    const domElement = JSDOM.fragment(toHtml(element)).firstElementChild;
    assert.ok(domElement);

    domElement.setAttribute(qualifiedName, "");
    element.properties = setAttribute(element, qualifiedName, "");

    assert.strictEqual(
      getAttribute(element, qualifiedName),
      domElement.getAttribute(qualifiedName),
    );
    assert.strictEqual(
      hasAttribute(element, qualifiedName),
      domElement.hasAttribute(qualifiedName),
    );
    const serializedElement = JSDOM.fragment(toHtml(element)).firstElementChild;
    assert.ok(serializedElement);
    assert.strictEqual(serializedElement.outerHTML, domElement.outerHTML);
  }
});

// getAttribute should return the attribute name here, as the DOM does, but
// hast-util-to-html@9.0.7 omits a value equal to the name of a boolean or overloaded boolean attribute.
// https://github.com/syntax-tree/hast-util-to-html/blob/a28501a81813e05ea919f10de5f66f0d8aa2af80/lib/handle/element.js#L192-L199
// The omission preserves the meaning of most boolean attributes under the HTML Standard:
// https://html.spec.whatwg.org/multipage/common-microsyntaxes.html#boolean-attributes
// It changes the meaning of download, whose value is a filename, so this appears to be an upstream bug:
// https://html.spec.whatwg.org/multipage/links.html#attr-hyperlink-download
void test("reads an attribute name set as its own value as an empty string", () => {
  for (const [tagName, qualifiedName] of [
    ["input", "disabled"],
    ["a", "download"],
  ] as const) {
    const element: hast.Element = { ...DIV, tagName };
    const domElement = JSDOM.fragment(toHtml(element)).firstElementChild;
    assert.ok(domElement);

    domElement.setAttribute(qualifiedName, qualifiedName);
    element.properties = setAttribute(element, qualifiedName, qualifiedName);

    assert.strictEqual(domElement.getAttribute(qualifiedName), qualifiedName);
    assert.strictEqual(getAttribute(element, qualifiedName), "");
    const serializedElement = JSDOM.fragment(toHtml(element)).firstElementChild;
    assert.ok(serializedElement);
    assert.strictEqual(serializedElement.getAttribute(qualifiedName), "");
  }
});

void test("stores scalar attributes as strings for ID and attribute selectors", () => {
  const element: hast.Element = { ...DIV };

  element.properties = setAttribute(element, "id", "example");
  element.properties = setAttribute(element, "data-label", "foo bar");

  assert.deepStrictEqual(element.properties, { id: "example", dataLabel: "foo bar" });
  assert.strictEqual(matches('#example[data-label="foo bar"]', element), true);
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
  assert.deepStrictEqual(unrelatedCircle.properties, {});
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

void test("resolves HTML attributes inside SVG HTML integration points", () => {
  for (const tagName of ["foreignObject", "desc", "title"]) {
    const input: hast.Element = { ...DIV, tagName: "input", properties: { maxLength: 10 } };
    const root: hast.Root = {
      type: "root",
      children: [{ ...DIV, tagName: "svg", children: [{ ...DIV, tagName, children: [input] }] }],
    };

    input.properties = setAttribute(input, "maxlength", "20", { root });

    assert.deepStrictEqual(input.properties, { maxLength: "20" });
    assert.strictEqual(toHtml(root), `<svg><${tagName}><input maxlength="20"></${tagName}></svg>`);
  }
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
