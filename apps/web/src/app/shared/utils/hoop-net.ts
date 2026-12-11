/** Mesh lines for the net SVG (viewBox 0 0 164 104). */
export function buildNetPaths(): { ribs: string; weave: string; rings: string } {
  const topY = 3;
  const botY = 100;
  const n = 6;
  const topX = (i: number) => 10 + i * (144 / n);
  const botX = (i: number) => 34 + i * (96 / n);
  const f = (v: number) => v.toFixed(1);
  let ribs = '';
  let weave = '';
  let rings = '';
  for (let i = 0; i <= n; i++) {
    ribs += `M${f(topX(i))} ${topY}L${f(botX(i))} ${botY}`;
  }
  for (let i = 0; i < n; i++) {
    weave += `M${f(topX(i))} ${topY}L${f(botX(i + 1))} ${botY}`;
    weave += `M${f(topX(i + 1))} ${topY}L${f(botX(i))} ${botY}`;
  }
  for (const t of [0.34, 0.67]) {
    const y = topY + t * (botY - topY);
    const x0 = topX(0) + (botX(0) - topX(0)) * t;
    const x1 = topX(n) + (botX(n) - topX(n)) * t;
    rings += `M${f(x0)} ${f(y)}L${f(x1)} ${f(y)}`;
  }
  return { ribs, weave, rings };
}
