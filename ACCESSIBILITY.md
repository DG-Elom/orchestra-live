# Accessibility

orchestra-live should be usable with a keyboard, a screen reader, reduced motion and a phone.

## What is in place

- Both views follow the system light/dark theme, with a toggle.
- Keyboard focus is visible; the 3D office has keyboard controls (arrows rotate, `+`/`-` zoom, `f` overview, `r` replay, `p` presentation, `Esc` exit).
- Interactive elements carry screen-reader labels, and new events and decision cards are announced through live regions.
- Animations respect `prefers-reduced-motion`.
- Both views work at phone width (the graph becomes an indented list).
- The interface is available in English and French.

## Known limits

- The 3D scene itself is a canvas: screen-reader users get the same information from the event feed, the details panel and the graph view, not from the scene.
- Not yet tested with every screen reader; Windows is untested in general.

## Report a barrier

Open an issue with the [`accessibility`](https://github.com/DG-Elom/orchestra-live/labels/accessibility) label: what you were trying to do, your browser, and the assistive technology you use.
