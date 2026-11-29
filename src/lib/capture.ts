const INLINE_TAGS = new Set([
  "A",
  "ABBR",
  "B",
  "BDI",
  "BDO",
  "CITE",
  "CODE",
  "DATA",
  "DEL",
  "DFN",
  "EM",
  "I",
  "INS",
  "KBD",
  "MARK",
  "Q",
  "RUBY",
  "S",
  "SAMP",
  "SMALL",
  "SPAN",
  "STRONG",
  "SUB",
  "SUP",
  "TIME",
  "U",
  "VAR",
]);

/**
 * `Range.cloneContents()` omits an inline ancestor when the selection sits wholly inside it.
 * Re-wrap the fragment up to the nearest block so links and emphasis survive Markdown conversion.
 */
function cloneRangePreservingInlineAncestors(range: Range): Node {
  let ancestor =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? (range.commonAncestorContainer as Element)
      : range.commonAncestorContainer.parentElement;
  let wrapped: Node = range.cloneContents();

  while (ancestor && INLINE_TAGS.has(ancestor.tagName)) {
    const clone = ancestor.cloneNode(false) as Element;
    clone.appendChild(wrapped);
    wrapped = clone;
    ancestor = ancestor.parentElement;
  }
  return wrapped;
}

/** `URL.canParse` would say the same, but it is missing from browsers this extension still runs in. */
function isAbsoluteUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

/** Serializes the current selection's first range to an HTML string ("" when empty). */
export function selectionToHtml(selection: Selection | null): string {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return "";
  const container = document.createElement("div");
  container.appendChild(cloneRangePreservingInlineAncestors(selection.getRangeAt(0)));
  // A clip is read away from its page, so a relative link leaves as the absolute URL the page
  // resolves it to. The serialized HTML is converted where the page's base no longer applies.
  // A link that is already absolute keeps the address exactly as its author wrote it.
  for (const link of container.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    if (!isAbsoluteUrl(link.getAttribute("href") ?? "")) link.setAttribute("href", link.href);
  }
  return container.innerHTML;
}
