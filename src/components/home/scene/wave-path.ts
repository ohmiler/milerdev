/** The shape of one ribbon of wave lines, in the units of its own SVG viewBox. */
export type WaveField = {
  width: number;
  height: number;
  lines: number;
  /** Distance between two points of a line. */
  step: number;
  /** The ribbon's middle, and how far it swings from it. */
  middle: number;
  swing: number;
  /** How many bends fit across the width. */
  bends: number;
};

export const WAVE_FIELDS = {
  hero: { width: 1440, height: 680, lines: 26, step: 24, middle: 335, swing: 118, bends: 1 },
  closing: { width: 1440, height: 480, lines: 22, step: 24, middle: 300, swing: 84, bends: 0.9 },
} as const satisfies Record<string, WaveField>;

export type WaveFieldName = keyof typeof WAVE_FIELDS;

/** One line of the ribbon at `time` seconds. The lines near `pull` lean towards it. */
export function wavePath(
  field: WaveField,
  line: number,
  time: number,
  pull: { x: number; y: number } | null = null,
): string {
  const across = line / (field.lines - 1) - 0.5;
  let path = '';
  for (let x = -field.step; x <= field.width + field.step; x += field.step) {
    const along = x / field.width;
    const twist = Math.sin(along * 4.3 * field.bends + time * 0.23 + 0.5);
    let y = field.middle
      + field.swing * 0.28 * Math.sin(along * 3.1 * field.bends + time * 0.31)
      + across * field.swing * 2 * twist
      + field.swing * 0.07 * Math.sin(along * 9 + across * 5 + time * 0.6);
    if (pull) {
      const near = Math.exp(-(((x - pull.x) / (field.width * 0.11)) ** 2));
      const distance = pull.y - y;
      y += distance * 0.34 * near * Math.exp(-((distance / (field.swing * 1.2)) ** 2));
    }
    path += `${path ? 'L' : 'M'}${x.toFixed(0)} ${y.toFixed(1)}`;
  }
  return path;
}
