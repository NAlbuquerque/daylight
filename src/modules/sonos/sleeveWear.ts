// Keep each jacket recognizable across tracks, artwork upgrades and restarts.
export function sleeveWear(identity: string) {
  let seed = 2166136261;
  for (const ch of identity) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Keep a visible tilt even at the shallow end of the ±10° variation.
  const angle = -15 - (random() - .5) * 20;
  // Draw one edge at a time in a 1000-unit square, then rotate it into place.
  const edges = Array.from({ length: 4 }, () => {
    let chips = '';
    let creases = '';
    for (let i = 0; i < 38; i++) {
      const start = i < 2 ? i * 1000 : random() * 1000;
      const depth = i < 2 ? 10 : 1 + random() * 4;
      for (let j = 0; j < 12; j++) {
        const x = Math.round(start + (random() - .5) * 40);
        const y = Math.round(random() ** 2 * depth);
        chips += `M${x} ${y}l${1 + Math.floor(random() * 9)} -1 -2 2Z`;
      }
    }
    const count = 3 + Math.floor(random() * 5);
    for (let i = 0; i < count; i++) {
      const start = Math.round(i === 0 ? 24 + random() * 90 : random() * 1000);
      const length = i === 0 ? start : Math.round(14 + random() ** 2 * 94);
      const drift = i === 0 ? -start : Math.round((random() - .5) * length);
      creases += `M${start} 0`;
      for (let j = 1; j <= 8; j++) {
        const x = Math.round(start + drift * j / 8 + random() * 2);
        creases += `L${x} ${Math.round(length * j / 8)}`;
      }
    }
    return { chips, creases };
  });
  return { angle, edges };
}
