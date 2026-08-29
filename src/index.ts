import type * as hast from "hast";
import { find, html, svg } from "property-information";

type Space = "html" | "svg";

export interface GetAttributeOptions {
  root?: Readonly<hast.Root>;
}

function findElementSpace(
  parent: Readonly<hast.Root | hast.Element>,
  target: Readonly<hast.Element>,
  space: Space,
): Space | undefined {
  const children =
    parent.type === "element" &&
    parent.tagName === "template" &&
    space === "html"
      ? (parent.content?.children ?? [])
      : parent.children;

  for (const child of children) {
    if (child.type !== "element") continue;
    const childSpace =
      space === "html" && child.tagName === "svg" ? "svg" : space;
    if (child === target) return childSpace;
    const descendantSpace = findElementSpace(child, target, childSpace);
    if (descendantSpace) return descendantSpace;
  }
  return undefined;
}

function stringifyAttributeValue(
  info: ReturnType<typeof find>,
  initialValue: unknown,
): string | null {
  let value = initialValue;

  if (info.overloadedBoolean && (value === info.attribute || value === "")) {
    value = true;
  } else if (
    info.boolean ||
    (info.overloadedBoolean && typeof value !== "string")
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
    return value
      .map((item) => String(item))
      .join(info.commaSeparated ? ", " : " ");
  }
  return String(value);
}

export function getAttribute(
  element: Readonly<hast.Element>,
  qualifiedName: string,
  options?: Readonly<GetAttributeOptions>,
): string | null {
  const rootSpace = options?.root
    ? findElementSpace(options.root, element, "html")
    : undefined;
  const schema =
    rootSpace === "svg" ||
    (rootSpace === undefined && element.tagName === "svg")
      ? svg
      : html;
  const requestedInfo = find(schema, qualifiedName);
  const requestedAttribute =
    schema.space === "html"
      ? requestedInfo.attribute.toLowerCase()
      : requestedInfo.attribute;
  const props = (element.properties ?? {}) as NonNullable<
    hast.Element["properties"]
  >;

  for (const propertyName in props) {
    const propertyInfo = find(schema, propertyName);
    const propertyAttribute =
      schema.space === "html"
        ? propertyInfo.attribute.toLowerCase()
        : propertyInfo.attribute;
    if (propertyAttribute !== requestedAttribute) continue;
    const value = stringifyAttributeValue(propertyInfo, props[propertyName]);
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
