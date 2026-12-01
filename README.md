# Section & List Tools

An Obsidian plugin with commands for the section under the cursor, built for
one-tap use from the mobile toolbar. Today it copies the section to the
clipboard.

## What gets copied

- The copy starts at the nearest heading at or above the cursor, heading line
  included, and runs to the next heading of the same or a higher level (fewer
  `#`), or to the end of the note. Subsections are included.
- With no heading above the cursor, it copies from the top of the note, after
  the properties (frontmatter), down to the first heading.
- `#` lines inside fenced code blocks are not treated as headings.
- Blank lines at the start and end of the copied text are dropped.

For example, with the cursor anywhere under `## A`:

```markdown
# Big
## A          <- copy starts here
text
### A.1
more text     <- and ends here
## B
```

## Using it

The plugin adds one command, **Copy current section**. Run it from the command
palette, give it a hotkey, or add it to the mobile toolbar:

1. Open **Settings → Toolbar** (called **Mobile** in older versions).
2. Choose **Add global command** and pick **Section & List Tools: Copy current
   section**.

## Installing

### With BRAT

1. Install and enable the **BRAT** community plugin.
2. Run **BRAT: Add a beta plugin for testing** and enter
   `Beaglefoot/obsidian-section-list-tools`.
3. Enable **Section & List Tools** in **Settings → Community plugins**.

### By hand

Download `main.js` and `manifest.json` from the latest release into
`<vault>/.obsidian/plugins/section-list-tools/`, then enable the plugin in
**Settings → Community plugins**.

## Development

```bash
npm install
npm run dev     # rebuild main.js on every change
npm run build   # type-check and build for release
npm test        # run the tests
```

The section logic lives in `src/section.ts` and has no Obsidian imports, so
`tests/section.test.ts` tests it with Vitest, without Obsidian.
`src/main.ts` registers the command and its icon.
