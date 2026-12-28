import { cn } from '@/lib/utils';

/**
 * The black ground and its one still light, behind the opening of a selling page
 * (docs/design/system.md, "The Dark Opening"). It reaches both screen edges from inside the page's
 * container, so the page's <main> needs `overflow-x-clip`. The text over it goes in an element with
 * `data-theme="dark"`, which re-binds the shared tokens the way the navigation bar does.
 */
export default function DarkOpeningGround({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'mx-[calc(50%-50vw)] bg-navy',
        '[background-image:radial-gradient(ellipse_30rem_15rem_at_60%_100%,color-mix(in_srgb,var(--brand-cyan)_26%,transparent),transparent_72%)]',
        'lg:[background-image:radial-gradient(ellipse_44rem_27rem_at_calc(50%_+_24rem)_88%,color-mix(in_srgb,var(--brand-cyan)_30%,transparent),transparent_72%)]',
        className,
      )}
    />
  );
}
