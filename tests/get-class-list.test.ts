import { getClassList } from "../src/index.ts";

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

function assertClassListMatchesDom(element: Readonly<hast.Element>, expected: string[]) {
  const domElement = JSDOM.fragment(toHtml(element)).firstElementChild;
  assert.ok(domElement);
  const domClassList = [...domElement.classList];
  assert.deepStrictEqual(domClassList, expected);
  assert.deepStrictEqual(getClassList(element), domClassList);
}

void test("missing class attribute => []", () => {
  assertClassListMatchesDom({ ...DIV }, []);
  assertClassListMatchesDom({ ...DIV, properties: {} }, []);
});

void test("empty class attribute => []", () => {
  assertClassListMatchesDom({ ...DIV, properties: { className: "" } }, []);
  assertClassListMatchesDom({ ...DIV, properties: { className: "\t\n\f\r " } }, []);
});

void test("splits on ASCII whitespace", () => {
  const element = {
    ...DIV,
    properties: { className: "\ta\nb\fc\rd e\t" },
  };
  assertClassListMatchesDom(element, ["a", "b", "c", "d", "e"]);
});

void test("does not split on other whitespace", () => {
  const element = {
    ...DIV,
    properties: { className: "a\vb\u00a0c" },
  };
  assertClassListMatchesDom(element, ["a\vb\u00a0c"]);
});

void test("removes duplicates while preserving order", () => {
  const element = {
    ...DIV,
    properties: { className: "b a b c a" },
  };
  assertClassListMatchesDom(element, ["b", "a", "c"]);
});

void test("uses the class attribute serialization", () => {
  assertClassListMatchesDom({ ...DIV, properties: { className: ["a", "b", "a"] } }, ["a", "b"]);
  assertClassListMatchesDom({ ...DIV, properties: { className: 42 } }, ["42"]);
  assertClassListMatchesDom({ ...DIV, properties: { className: true } }, []);
  assertClassListMatchesDom({ ...DIV, properties: { className: false } }, []);
});

void test("class and className conflict", () => {
  assertClassListMatchesDom({ ...DIV, properties: { className: "a", class: "b" } }, ["a"]);
  assertClassListMatchesDom({ ...DIV, properties: { class: "b", className: "a" } }, ["b"]);
  assertClassListMatchesDom({ ...DIV, properties: { className: null, class: "b" } }, ["b"]);
  assertClassListMatchesDom({ ...DIV, properties: { class: null, className: "a" } }, ["a"]);
});

void test("returns an array snapshot", () => {
  const properties = { className: "a" };
  const element: hast.Element = {
    ...DIV,
    properties,
  };
  const classList = getClassList(element);
  assertClassListMatchesDom(element, ["a"]);

  properties.className = "b";
  classList.push("c");

  assert.deepStrictEqual(classList, ["a", "c"]);
  assertClassListMatchesDom(element, ["b"]);
});
