/**
 * The box a sparkline is drawn in. The path and the SVG around it share it:
 * drawn for one size and shown in another, the line ran into the price beside
 * it.
 */
export const SPARKLINE_BOX = { width: 74, height: 24 };

/** An SVG path, or null when there are too few values for a line. */
export function sparklinePath(values: number[]): string | null {
  if (values.length < 2) return null;

  const { width, height } = SPARKLINE_BOX;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);

  return values
    .map((value, index) => {
      const x = (index * step).toFixed(2);
      // SVG counts y downwards, so the highest price belongs at zero.
      const y = (height - ((value - min) / span) * height).toFixed(2);
      return `${index === 0 ? "M" : "L"}${x},${y}`;
    })
    .join(" ");
}
