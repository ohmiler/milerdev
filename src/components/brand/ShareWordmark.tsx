import { WORDMARK } from './wordmark-paths';

/**
 * The wordmark for the share pictures. Their renderer has no classes, CSS variables or `currentColor` from the
 * page, so the size and both colours are given.
 */
export default function ShareWordmark({ height, color, accent }: { height: number; color: string; accent: string }) {
  const { width, height: unitHeight, miler, de, chevron, chevronStroke } = WORDMARK;
  return (
    <svg viewBox={`0 0 ${width} ${unitHeight}`} width={Math.round((height * width) / unitHeight)} height={height} fill="none">
      <path d={miler} fill={color} />
      <path d={de} fill={accent} />
      <path d={chevron} stroke={accent} strokeWidth={chevronStroke} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
