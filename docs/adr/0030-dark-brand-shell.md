# ADR 0030: The site opens dark and reads light

- Status: Accepted (the owner shared a new brand banner, approved the mockup and asked for it to be built on 2026-12-28). Extended the same day: the owner approved which groups of pages also open dark; see "Page Patterns" in [the design guide](../design/system.md#6-page-patterns)
- Date: 2026-12-28
- Decision owners: MilerDev owner and engineering
- Scope: The brand mark and every dark surface: the promotion bar, navigation, footer, dark sections and generated course covers
- Amends: ADR 0024 (the dark tier's value) and ADR 0028 decision 10 (the look of the shared bars)
- Mockup: https://claude.ai/artifact/DDpvA7YkMeiUuQAQpMV1gd (private to the owner)

## Context

The new banner is black, with a MILERDE> wordmark in white and cyan and a green-to-blue light. The site was white with navy panels and a round icon beside the name in plain type, so a visitor from YouTube or Facebook met two different brands.

An all-dark site was drawn as well. It was rejected: course descriptions, lessons, prices and forms are long Thai text, and they are read faster in dark ink on white.

## Decision

1. **Dark at the edges, light in the middle.** The promotion bar, navigation and footer are black on every public page. Text, prices, forms and lessons stay on white and `--muted`.
2. **One black.** `--navy` becomes `#05070b` and `--navy-raised` becomes `#10161f`, so every dark panel matches the bars. The tokens keep their names: renaming them would touch about 120 places and change nothing a visitor sees.
3. **The wordmark is drawn, not typed.** `Wordmark` holds the outlines of Nunito Black (SIL OFL 1.1) at the banner's spacing, plus the chevron. No font loads for it. "MILER" follows the text colour around it, "DE>" is always `--brand-cyan`.
4. **The bars use the existing dark theme.** `data-theme="dark"` on the header and footer re-binds the shared tokens, so buttons, skeletons and focus rings need no second set of styles. Menus that open from the header are drawn at the end of the page and stay light.
5. **The page being read** has a cyan rule under its link instead of a filled pill.

## Consequences

- The primary button on light surfaces stays `#0062cc`: white text on the brand cyan is 2.5:1.
- The round icon stays in places that need a square: the favicon and structured data. Certificates and emails kept it, and the older navy, until 2026-12-29, when they were redrawn with the wordmark on brand black.
- The share images follow the tokens and turn black with the site.
- The Home hero follows in [ADR 0031](0031-home-hero-moves.md).
