/** Select a complete Markdown section, ignoring headings inside fenced code. */
export function contextSection(
  raw: string,
  name: string,
): { content: string; start: number; end: number } {
  const lines = raw.split("\n");
  const headings: { name: string; level: number; line: number }[] = [];
  let fence: { marker: string; length: number } | undefined;
  for (const [index, line] of lines.entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = { marker: marker[0] ?? "", length: marker.length };
      else if (
        marker.startsWith(fence.marker) &&
        marker.length >= fence.length &&
        /^ {0,3}(?:`+|~+)\s*$/.test(line)
      )
        fence = undefined;
      continue;
    }
    if (fence) continue;
    const heading = /^ {0,3}(#{1,6})[ \t]+(.+)$/.exec(line);
    if (heading?.[1] && heading[2])
      headings.push({
        name: heading[2].replace(/\s+#+\s*$/, "").trimEnd(),
        level: heading[1].length,
        line: index,
      });
  }
  const matches = headings.filter((heading) => heading.name === name);
  const selected = matches[0];
  if (matches.length !== 1 || !selected)
    throw new Error(
      `Section must match one exact heading; found ${matches.length} for ${JSON.stringify(name)}`,
    );
  const next = headings.find(
    (heading) => heading.line > selected.line && heading.level <= selected.level,
  );
  const end = next?.line ?? lines.length;
  return { content: lines.slice(selected.line, end).join("\n"), start: selected.line + 1, end };
}
