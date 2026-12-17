import type * as hast from "hast";
import { find, html, svg } from "property-information";

type Space = "html" | "svg";

export interface GetAttributeOptions {
  root?: Readonly<hast.Root>;
}

export type SetAttributeOptions = GetAttributeOptions;

export type RemoveAttributeOptions = GetAttributeOptions;

// SVG elements defined as HTML integration points: https://html.spec.whatwg.org/multipage/parsing.html#html-integration-point
const SVG_HTML_INTEGRATION_POINTS: ReadonlySet<string> = new Set([
  "foreignObject",
  "desc",
  "title",
]);

function findElementSpace(
  parent: Readonly<hast.Root | hast.Element>,
  target: Readonly<hast.Element>,
  space: Space,
): Space | undefined {
  const children =
    parent.type === "element" && parent.tagName === "template" && space === "html"
      ? (parent.content?.children ?? [])
      : parent.children;

  for (const child of children) {
    if (child.type !== "element") continue;
    const childSpace = space === "html" && child.tagName === "svg" ? "svg" : space;
    if (child === target) return childSpace;
    const contentSpace =
      childSpace === "svg" && SVG_HTML_INTEGRATION_POINTS.has(child.tagName) ? "html" : childSpace;
    const descendantSpace = findElementSpace(child, target, contentSpace);
    if (descendantSpace) return descendantSpace;
  }
  return undefined;
}

function findElementSchema(element: Readonly<hast.Element>, root?: Readonly<hast.Root>) {
  const rootSpace = root ? findElementSpace(root, element, "html") : undefined;
  return rootSpace === "svg" || (rootSpace === undefined && element.tagName === "svg") ? svg : html;
}

function stringifyAttributeValue(
  info: ReturnType<typeof find>,
  initialValue: hast.Properties[string],
): string | null {
  let value = initialValue;

  if (info.overloadedBoolean && (value === info.attribute || value === "")) {
    value = true;
  } else if (
    (info.boolean || info.overloadedBoolean) &&
    (typeof value !== "string" || value === info.attribute || value === "")
  ) {
    value = Boolean(value);
  }

  if (
    value === undefined ||
    value === null ||
    value === false ||
    (typeof value === "number" && Number.isNaN(value))
  ) {
    return null;
  }
  if (value === true) return "";
  if (Array.isArray(value)) {
    const list = value.map((item) => String(item)).join(info.commaSeparated ? ", " : " ");
    // Splitting on commas yields no token after a comma that ends the string: "a," is ["a"] and "a, ," is ["a", ""].
    // https://infra.spec.whatwg.org/#split-on-commas
    // comma-separated-tokens therefore writes another comma after a trailing empty item.
    // https://github.com/wooorm/comma-separated-tokens/blob/1c089f821008a95b4c001b5c288fa705506ea784/index.js#L64-L65
    return info.commaSeparated && value.at(-1) === "" ? `${list},` : list;
  }
  return String(value);
}

function parseAttributeValue(
  info: ReturnType<typeof find>,
  value: string,
): string | string[] | true {
  if (info.property === "className") return value.split(ASCII_WHITESPACE).filter(Boolean);
  if (info.boolean && value === "") return true;
  return value;
}

function findPropertyInfo(schema: typeof html, name: string) {
  const info = find(schema, name);
  // property-information 7 uses a global dash regexp whose lastIndex survives find() calls.
  // For example, repeated lookups can alternate between datafoo-bar and data-foo-bar.
  // This override stabilizes name resolution inside these utilities. hast-util-to-html 9
  // calls find() independently, so later serialization can still exhibit that alternation
  // even when the returned properties preserve the original key. Serializer comparisons
  // must start from the same regexp state to distinguish this dependency behavior from
  // attribute loss or renaming introduced here.
  if (/^data[-\w.:]+$/i.test(name) && name.charAt(4) !== "-" && /-[a-z]/.test(name.slice(4))) {
    return Object.create(info, {
      attribute: { value: name },
      property: { value: name },
    }) as typeof info;
  }
  return info;
}

function attributeName(schema: typeof html, info: ReturnType<typeof find>) {
  return schema.space === "html"
    ? info.attribute.replace(/[A-Z]/g, (letter) => letter.toLowerCase())
    : info.attribute;
}

function normalizeInfo(schema: typeof html, info: ReturnType<typeof find>) {
  const attribute = attributeName(schema, info);
  const canonical = findPropertyInfo(schema, attribute);
  const serialized = attributeName(schema, findPropertyInfo(schema, canonical.property));
  return {
    attribute,
    property: serialized === attribute ? canonical.property : attribute,
  };
}

export function getAttribute(
  element: Readonly<hast.Element>,
  qualifiedName: string,
  options?: Readonly<GetAttributeOptions>,
): string | null {
  const schema = findElementSchema(element, options?.root);
  const attribute = attributeName(schema, findPropertyInfo(schema, qualifiedName));
  for (const name in element.properties) {
    const info = findPropertyInfo(schema, name);
    if (attributeName(schema, info) !== attribute) continue;
    const value = stringifyAttributeValue(info, element.properties[name]);
    if (value !== null) return value;
  }
  return null;
}

export function hasAttribute(
  element: Readonly<hast.Element>,
  qualifiedName: string,
  options?: Readonly<GetAttributeOptions>,
): boolean {
  return getAttribute(element, qualifiedName, options) !== null;
}

/**
 * Checks whether a string is a
 * {@link https://dom.spec.whatwg.org/#valid-attribute-local-name | valid attribute local name}.
 * A name is invalid if it is empty or contains any of the following:
 *
 * - ASCII whitespace: U+0009 TAB, U+000A LF, U+000C FF, U+000D CR, or U+0020 SPACE
 * - U+0000 NULL
 * - U+002F (/)
 * - U+003D (=)
 * - U+003E (>)
 *
 * @param name - String to check.
 * @returns `true` if the string is a valid attribute local name; otherwise, `false`.
 */
export function isValidAttributeLocalName(name: string): boolean {
  return /^[^\t\n\f\r \0/=>]+$/u.test(name);
}

/**
 * Returns new properties for an element with the given attribute set.
 *
 * @param element - Element whose properties are read.
 * @param qualifiedName - Attribute name, or a hast property name such as `className`.
 * @param value - Attribute value.
 * @param options - Options for resolving the namespace of the element.
 * @returns New properties to assign to the element.
 * @throws {@link DOMException} named `InvalidCharacterError` if `qualifiedName` is not a
 * {@link https://dom.spec.whatwg.org/#valid-attribute-local-name | valid attribute local name}.
 * A name is invalid if it is empty or contains any of the following:
 *
 * - ASCII whitespace: U+0009 TAB, U+000A LF, U+000C FF, U+000D CR, or U+0020 SPACE
 * - U+0000 NULL
 * - U+002F (/)
 * - U+003D (=)
 * - U+003E (>)
 */
export function setAttribute(
  element: Readonly<hast.Element>,
  qualifiedName: string,
  value: string,
  options?: Readonly<SetAttributeOptions>,
): hast.Properties {
  if (!isValidAttributeLocalName(qualifiedName)) {
    throw new DOMException(
      `${JSON.stringify(qualifiedName)} is not a valid attribute local name`,
      "InvalidCharacterError",
    );
  }
  const schema = findElementSchema(element, options?.root);
  const { attribute, property } = normalizeInfo(schema, findPropertyInfo(schema, qualifiedName));
  const propertyValue = parseAttributeValue(findPropertyInfo(schema, property), value);
  const properties = new Map<string, hast.Properties[string]>();
  for (const name in element.properties) {
    if (attributeName(schema, findPropertyInfo(schema, name)) === attribute) {
      properties.set(property, propertyValue);
    } else {
      properties.set(name, element.properties[name]);
    }
  }
  properties.set(property, propertyValue);
  return Object.fromEntries(properties);
}

export function removeAttribute(
  element: Readonly<hast.Element>,
  qualifiedName: string,
  options?: Readonly<RemoveAttributeOptions>,
): hast.Properties {
  const schema = findElementSchema(element, options?.root);
  const attribute = attributeName(schema, findPropertyInfo(schema, qualifiedName));
  const properties = new Map<string, hast.Properties[string]>();
  for (const name in element.properties) {
    if (attributeName(schema, findPropertyInfo(schema, name)) !== attribute) {
      properties.set(name, element.properties[name]);
    }
  }
  return Object.fromEntries(properties);
}

// Ordered set parsing splits on WHATWG Infra's ASCII whitespace: https://infra.spec.whatwg.org/#ascii-whitespace
const ASCII_WHITESPACE = /[\t\n\f\r ]+/u;

function parseClassList(value: string): string[] {
  return [...new Set(value.split(ASCII_WHITESPACE).filter(Boolean))];
}

export function getClassList(
  element: Readonly<hast.Element>,
  options?: Readonly<GetAttributeOptions>,
): string[] {
  return parseClassList(getAttribute(element, "class", options) ?? "");
}

export function setClassList(
  element: Readonly<hast.Element>,
  classNames: readonly string[],
  options?: Readonly<SetAttributeOptions>,
): hast.Properties {
  return setAttribute(element, "class", parseClassList(classNames.join(" ")).join(" "), options);
}
