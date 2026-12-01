# ADR 0020: Body text in IBM Plex Sans Thai

- Status: Accepted (the owner approved the Home redesign mockup that uses it on 2026-12-01)
- Date: 2026-12-01
- Decision owners: MilerDev owner and engineering
- Scope: The running-text font on every page, admin included
- Relates to: ADR 0001 (the visual system); ADR 0021 (the Home redesign that introduced it)

## Context

Every page set both headings and running text in Prompt. Prompt is a display face: at body sizes its wide, heavy shapes make long Thai paragraphs, FAQ answers and course descriptions tiring to read, and headings and text look alike, so the type hierarchy is flat. The Home redesign mockup the owner approved on 2026-12-01 pairs Prompt headings with IBM Plex Sans Thai text.

## Decision

1. **`--font-body` is IBM Plex Sans Thai** (weights 400, 500, 600 and 700, Thai and Latin subsets, loaded with `next/font`), falling back to Inter and the system sans. It drives `font-sans`, so every page's running text, form and table changes at once.
2. **Headings keep Prompt.** `--font-display` (`font-heading`) is unchanged, so the brand's headings look as before.
3. **Code keeps its monospace stack.**

## Consequences

- Running text reads lighter and narrower; some lines wrap differently, so pages may grow or shrink slightly.
- One more font family loads on every page (about four weights); `next/font` self-hosts it with `display: swap`.
- A page that wants Prompt for a non-heading element (a price, a button label) sets `font-heading` on it.
