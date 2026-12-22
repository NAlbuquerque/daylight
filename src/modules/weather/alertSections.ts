const labels = new Map([
  ['WHAT', 'What to expect'], ['WHEN', 'When'], ['WHERE', 'Affected areas'],
  ['IMPACT', 'Impacts'], ['IMPACTS', 'Impacts'], ['HAZARD', 'Hazard'], ['HAZARDS', 'Hazards'],
  ['SOURCE', 'Source'], ['ADDITIONAL DETAILS', 'Additional details'], ['ADDITIONAL INFORMATION', 'Additional information'],
]);

// Only split known NWS headings at line boundaries. Keep any preamble and
// unrecognized formats intact, including bulletins with no headings at all.
export function alertSections(description?: string, area?: string) {
  const text = description?.trim() ?? '';
  const sections: { title: string; text: string }[] = [];
  const headings = /^[ \t]*(?:\*[ \t]*)?([A-Z ]+?)[ \t]*(?:\.{3}|…|:)[ \t]*/gm;
  let start = 0;
  let title = 'Description';
  function append(end: number) {
    const body = text.slice(start, end).trim();
    if (body) sections.push({ title, text: body });
  }
  for (const match of text.matchAll(headings)) {
    const label = labels.get(match[1]);
    if (!label) continue;
    append(match.index);
    title = label;
    start = match.index + match[0].length;
  }
  append(text.length);
  if (area && !sections.some(section => section.title === 'Affected areas')) {
    sections.push({ title: 'Affected areas', text: area });
  }
  return sections;
}
