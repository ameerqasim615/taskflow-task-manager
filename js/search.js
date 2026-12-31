import { escapeRegExp } from "./utils.js";

export function appendHighlightedText(element, value, query) {
  const text = String(value || "");
  const normalizedQuery = query.trim();
  if (!normalizedQuery) {
    element.textContent = text;
    return;
  }

  const matcher = new RegExp(escapeRegExp(normalizedQuery), "gi");
  let cursor = 0;
  let match;
  while ((match = matcher.exec(text)) !== null) {
    element.append(document.createTextNode(text.slice(cursor, match.index)));
    const mark = document.createElement("mark");
    mark.textContent = match[0];
    element.append(mark);
    cursor = match.index + match[0].length;
  }
  element.append(document.createTextNode(text.slice(cursor)));
}
