# ADR 0031: The Home hero is the brand banner, and it moves

- Status: Accepted (the owner asked for animated waves, a mesh gradient, mouse parallax, GSAP and a WebGL shader, approved the moving mockup, and asked for it to be built on 2026-12-28)
- Date: 2026-12-28
- Decision owners: MilerDev owner and engineering
- Scope: The first and last sections of the public Home page
- Amends: ADR 0018 ("Nothing in the hero moves"), ADR 0021 (hero title and lead, closing card beside the questions, "no fade on scroll") and ADR 0028 decision 1 (the cut-out on a pale-blue panel). Follows ADR 0030.
- Mockup: https://claude.ai/artifact/DDpvA7YkMeiUuQAQpMV1gd (private to the owner)

## Context

The new brand banner sells more than code: "Build Beyond Code.", with the AI tools the courses now teach with, on black with moving light. After ADR 0030 the site has the banner's bars, but Home still opened white, with the older title and photo.

## Decision

1. **The hero is the banner.** The slogan is the page's `h1`, the lead is "เรียนรู้เทคโนโลยี สร้างซอฟต์แวร์ และต่อยอดสู่ธุรกิจในยุค AI", and the founder stands on the right with his laptop. "จารย์โอม", the channel's numbers, the rating and both actions stay. On a phone the picture is above the text.
2. **The slogan is set in Montserrat 700**, loaded by the hero only. It has no Thai, so nothing else may use it.
3. **Claude, Claude Code, ChatGPT and Gemini marks** float around the portrait because the courses teach with them. They are decoration (empty `alt`), in their owners' colours, and claim no partnership.
4. **The page closes on the same light.** The call to action moves out of the card beside the questions into a full-width band above the footer.
5. **On black, the main button is the brand cyan with dark ink** (`variant="brand"`, 7.47:1). On white it stays `--primary`.

### How it moves

| Part | Made with | Where |
| --- | --- | --- |
| Drifting lights | CSS gradients moved by `transform` | Everywhere; also the picture when nothing else runs |
| Aurora | One fragment shader in plain WebGL, at about half the pixels | Hero, from 768px up |
| Wave lines | SVG paths redrawn every second frame | Both sections |
| Pointer parallax, floating icons, the closing heading | GSAP | Both sections |
| The entrance | CSS, starting with the first paint | Hero |

- **The page never waits for motion.** The server sends the finished picture. The script that moves it (3.4 KB compressed, shader included) and GSAP (27 KB) load after the page, in their own files. The portrait is visible from the first paint.
- **The entrance is CSS, not GSAP.** GSAP arrives after the first paint, so it would have to hide text a visitor is already reading.
- **Plain WebGL, not three.js.** The same scene in three.js adds about 135 KB of compressed script.
- **It rests** when the section is off screen, the tab is hidden, or the visitor presses the pause button that each scene carries (WCAG 2.2.2). One press stops both scenes. With reduced motion everything is still: GSAP is not loaded and the shader never starts.
- **Text stays readable.** From 768px up a shade and a mask thin the light and the wave lines behind the text. The lines need it most: where they cross they add up to one bright knot, which took the slogan down to 1.4:1 before the mask. Measured over the moving light, the lowest text is now 5.1:1.
- **It gives up when it is too heavy.** A browser that would draw WebGL on the processor never starts the shader, and one that needs more than 40 ms for most of the first 120 frames drops it. The drifting lights remain.

## Consequences

- Nothing on Home says "เรียนเขียนโค้ด" in the title any more. The page title and description, which search engines show, are unchanged.
- `gsap` is a new dependency, under its own no-charge licence, not MIT.
- The other sections of Home stay still. New motion elsewhere needs its own reason.
- The older cut-out, `public/images/home/founder-cutout.webp`, is no longer used.
- The marks belong to Anthropic, OpenAI and Google. If one of them objects, remove its line from `TOOL_ICONS`.
