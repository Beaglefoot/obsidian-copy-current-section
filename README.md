# Section and List Tools

An Obsidian plugin with commands for the section or list under the cursor,
built for one-tap use from the mobile toolbar:

- **Copy current section** copies the section to the clipboard.
- **Clear current section** deletes everything under the section's heading.
- **Reset checkboxes in current list** unchecks every checkbox in the list.

List items can also be moved by dragging them by grips that appear beside the
list, or with hotkeys.

## Copy current section

<img src="docs/copy-section.gif" width="320" alt="Tapping Copy section on the mobile toolbar copies the section under the cursor, then pasting it shows the heading, its text and its subsection">

- The copy starts at the nearest heading at or above the cursor, heading line
  included, and runs to the next heading of the same or a higher level (fewer
  `#`), or to the end of the note. Subsections are included.
- With no heading above the cursor, it copies from the top of the note, after
  the properties (frontmatter), down to the first heading.
- `#` lines inside fenced code blocks are not treated as headings.
- Blank lines at the start and end of the copied text are dropped.
- This is the only place the plugin uses the clipboard, and it only writes to
  it: nothing reads what you copied elsewhere.

For example, with the cursor anywhere under `## A`:

```markdown
# Big
## A          <- copy starts here
text
### A.1
more text     <- and ends here
## B
```

## Clear current section

<img src="docs/clear-section.gif" width="320" alt="Tapping Clear section empties the section under its heading, and Undo brings it back">

- Keeps the heading line and deletes everything under it, down to where a copy
  would end, subsections included. One empty line is left for the cursor.
- With no heading above the cursor, it clears the text between the properties
  (frontmatter) and the first heading. The properties are never touched.
- There is no confirmation: undo brings the whole section back in one step.

## Reset checkboxes in current list

<img src="docs/reset-checkboxes.gif" width="320" alt="Tapping Reset checkboxes unchecks every checkbox in the list, nested ones included">

- Unchecks every checkbox in the list under the cursor, nested items included:
  `[x]`, and also other statuses such as `[-]` and `[/]` from themes and the
  Tasks plugin.
- The list runs on across blank lines between items. It ends at the first line
  that is neither a list item nor indented under one, such as a paragraph or a
  heading.
- Checkboxes inside code blocks are left alone.
- One reset is one undo step.

## Moving list items

<img src="docs/drag-touch.gif" width="320" alt="On a touch screen, a tap left of a list shows grips; dragging them moves items, nested items along, and renumbers a numbered list">

<img src="docs/drag-mouse.gif" width="640" alt="With a mouse, moving the pointer left of a list shows grips; dragging moves items among their siblings">

List items are dragged by grips: six dots just left of each item's bullet,
number or checkbox, like the handles on Google Keep checklist items.

- The grips stay hidden until you want them. On a touch screen, tap anywhere to
  the left of a list: grips appear beside every item in that list. That tap
  doesn't move the cursor or raise the keyboard. With a mouse, just move the
  pointer to the left of a list.
- Press a grip and drag at once; there's no need to hold. While you drag, the
  item is highlighted and a line shows where it will land. Near the top or
  bottom of the editor, the note scrolls.
- The item takes its nested items and continuation lines along. It lands only
  among its siblings, the items under the same parent; indent or unindent it to
  change its level.
- A numbered list is renumbered after a move.
- Letting go where the item started, or away from the list, changes nothing.
  One move is one undo step.
- The grips stay up after a drop, for the next move. They hide when you tap
  elsewhere, when you type, or a few seconds after you last used them.
- Dragging works in Live Preview and source mode, not in Reading view.

The **Move list item up** and **Move list item down** commands do the same from
the keyboard, one sibling at a time, and stop at the first or last sibling.
They have no default hotkeys: search for **Move list item** in
**Settings → Hotkeys** and assign your own. **Ctrl+Cmd+↑** and **Ctrl+Cmd+↓**
are free on macOS. They have no toolbar icons.

<img src="docs/move-hotkeys.gif" width="640" alt="In Settings → Hotkeys, searching for move list item and assigning Ctrl+Cmd+Down and Ctrl+Cmd+Up to the two commands; then those keys move the item under the cursor among its siblings, and renumber a numbered list">

## Using it

Run the commands from the command palette, give them hotkeys, or add them to
the mobile toolbar, where each has its own icon:

1. Open **Settings → Toolbar** (called **Mobile** in older versions).
2. Choose **Add global command** and pick a **Section and List Tools**
   command, such as **Section and List Tools: Copy current section**.

## Installing

### From Community plugins

1. Open **Settings → Community plugins** and, if asked, turn on community
   plugins.
2. Choose **Browse** and search for **Section and List Tools**.
3. Choose **Install**, then **Enable**.

The plugin's page in the Obsidian community directory is
[community.obsidian.md/plugins/section-list-tools](https://community.obsidian.md/plugins/section-list-tools).

### With BRAT

1. Install and enable the **BRAT** community plugin.
2. Run **BRAT: Add a beta plugin for testing** and enter
   `Beaglefoot/obsidian-section-list-tools`.
3. Enable **Section and List Tools** in **Settings → Community plugins**.

### By hand

Download `main.js`, `manifest.json` and `styles.css` from the latest release
into `<vault>/.obsidian/plugins/section-list-tools/`, then enable the plugin in
**Settings → Community plugins**.

## Development

```bash
npm install
npm run dev     # rebuild main.js on every change
npm run build   # type-check and build for release
npm test        # run the tests
```

The section logic lives in `src/section.ts` and the list logic in
`src/list.ts`. Neither imports Obsidian, so the tests in `tests/` run them with
Vitest, without Obsidian.
`src/main.ts` registers the commands and their icons, and `src/drag.ts` is the
CodeMirror extension behind the grips.

### Releasing

1. Set the new version in `manifest.json` and `package.json`, add it to
   `versions.json` with its minimum Obsidian version, and commit.
2. Push an annotated tag named after the version, such as `1.3.1`, with the
   release notes as its message.

The release workflow in `.github/workflows/release.yml` checks the tag against
the manifest, builds and tests the plugin, attests `main.js`, `manifest.json`
and `styles.css`, and creates the GitHub release with them.
