import geography from './radar-map.json' with { type: 'json' };

// scripts/radar-map.py stores Web Mercator paths in 400 km tiles at 250 m per unit.
export function radarMap(bounds: number[], labelsOnly: boolean) {
  const [left, bottom, right, top] = bounds.map(value => value / 250);
  const width = right - left;
  const height = top - bottom;
  const pixels = Math.round(800 * height / width);
  function path(layer: Record<string, string>) {
    let result = '';
    for (let x = Math.floor(left / 1600); x <= Math.floor(right / 1600); x++) {
      for (let y = Math.floor(-top / 1600); y <= Math.floor(-bottom / 1600); y++) {
        result += layer[`${x},${y}`] ?? '';
      }
    }
    return result;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 ${pixels}">`;
  if (!labelsOnly) return `${svg}
    <rect width="800" height="${pixels}" fill="#c6e1f5"/>
    <g transform="scale(${800 / width}) translate(${-left} ${top})">
      <path fill="#f6f7fa" d="${path(geography.land)}"/>
      <path fill="#c6e1f5" d="${path(geography.lakes)}"/>
      <path fill="none" stroke="#b5c1ce" stroke-width="1.6" vector-effect="non-scaling-stroke" d="${path(geography.borders)}"/>
    </g>
  </svg>`;
  const labels: { x: number; y: number; half: number }[] = [{ x: 400, y: pixels / 2, half: 32 }];
  let cities = '';
  // Cities are ordered by population. Reserve space for the pin and larger cities.
  for (const city of geography.cities) {
    const x = Math.round((city.x - left) / width * 800);
    const y = Math.round((city.y + top) / height * pixels);
    const half = city.name.length * 6.5 + 8;
    if (x < half || x > 800 - half || y < 34 || y > pixels - 25 ||
      labels.some(label => Math.abs(label.x - x) < half + label.half && Math.abs(label.y - y) < 42)) continue;
    labels.push({ x, y, half });
    const name = city.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    cities += `<circle cx="${x}" cy="${y}" r="4"/><text x="${x}" y="${y - 10}">${name}</text>`;
    if (labels.length > 12) break;
  }
  return `${svg}
    <g font-family="sans-serif" font-weight="600" font-size="21" text-anchor="middle" fill="#415369" stroke="white" stroke-width="4" paint-order="stroke">${cities}</g>
  </svg>`;
}
