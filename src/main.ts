import { addIcon, Editor, EditorChange, Hotkey, Notice, Platform, Plugin } from "obsidian";
import { dragHandles } from "./drag";
import { checkedBoxes, findListAt, itemAt, moveItem, siblingsOf } from "./list";
import { findSection, findSectionBody } from "./section";

/**
 * Toolbar icons, drawn on Lucide's 24-unit grid and scaled to the 100-unit
 * viewBox that `addIcon` expects; the strokes follow the theme's icon stroke
 * width.
 */
const ICONS = {
	/**
	 * Lucide's `copy` icon with a section in the front page: a thicker heading
	 * line over two text lines.
	 */
	copySection: {
		id: "section-list-tools-copy-section",
		svg: `<rect x="8" y="8" width="14" height="14" rx="2" ry="2"/>
	<path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
	<path d="M11.5 12h5" style="stroke-width: calc(var(--icon-stroke) * 1.7)"/>
	<path d="M11.5 15.5h7"/>
	<path d="M11.5 18.5h5"/>`,
	},
	/** A heading line that stays, dotted text lines under it, and a cross. */
	clearSection: {
		id: "section-list-tools-clear-section",
		svg: `<path d="M3 5h11" style="stroke-width: calc(var(--icon-stroke) * 1.7)"/>
	<path d="M3 11h8" stroke-dasharray="1.5 3"/>
	<path d="M3 17h6" stroke-dasharray="1.5 3"/>
	<path d="m15 12 6 6"/>
	<path d="m21 12-6 6"/>`,
	},
	/** Two empty checkboxes beside a counter-clockwise arrow. */
	resetCheckboxes: {
		id: "section-list-tools-reset-checkboxes",
		svg: `<rect x="3" y="4" width="6" height="6" rx="1"/>
	<rect x="3" y="14" width="6" height="6" rx="1"/>
	<path d="M12 12a4.5 4.5 0 1 0 4.5-4.5 4.875 4.875 0 0 0-3.37 1.37L12 10"/>
	<path d="M12 7.5V10h2.5"/>`,
	},
};

/**
 * Default hotkeys for moving list items: Ctrl+Cmd+Up/Down on macOS, which
 * nothing in Obsidian or macOS uses. Option+Up/Down would be the familiar
 * choice, but it moves the caret to the start or end of the line. Other
 * platforms get no default.
 */
function moveHotkey(key: "ArrowUp" | "ArrowDown"): Hotkey[] {
	return Platform.isMacOS ? [{ modifiers: ["Mod", "Ctrl"], key }] : [];
}

function lucideIcon(paths: string) {
	return `<g transform="scale(4.1666667)" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
	${paths}
</g>`;
}

/** A change that replaces lines `from` to `to` (exclusive) with `text`. */
function replaceLines(
	editor: Editor,
	from: number,
	to: number,
	text: string,
): EditorChange {
	if (to < editor.lineCount()) {
		return { from: { line: from, ch: 0 }, to: { line: to, ch: 0 }, text: text + "\n" };
	}
	const last = editor.lineCount() - 1;
	return {
		from: { line: from, ch: 0 },
		to: { line: last, ch: editor.getLine(last).length },
		text,
	};
}

export default class SectionListToolsPlugin extends Plugin {
	async onload() {
		for (const icon of Object.values(ICONS)) {
			addIcon(icon.id, lucideIcon(icon.svg));
		}

		this.addCommand({
			id: "copy-section",
			name: "Copy current section",
			icon: ICONS.copySection.id,
			editorCallback: (editor: Editor) => this.copySection(editor),
		});

		this.addCommand({
			id: "clear-section",
			name: "Clear current section",
			icon: ICONS.clearSection.id,
			editorCallback: (editor: Editor) => this.clearSection(editor),
		});

		this.addCommand({
			id: "reset-checkboxes",
			name: "Reset checkboxes in current list",
			icon: ICONS.resetCheckboxes.id,
			editorCallback: (editor: Editor) => this.resetCheckboxes(editor),
		});

		// Moving list items has no toolbar icons: on touch screens items are
		// dragged by the grips beside them; these commands are for hotkeys.
		this.addCommand({
			id: "move-list-item-up",
			name: "Move list item up",
			hotkeys: moveHotkey("ArrowUp"),
			editorCallback: (editor: Editor) => this.moveListItem(editor, -1),
		});

		this.addCommand({
			id: "move-list-item-down",
			name: "Move list item down",
			hotkeys: moveHotkey("ArrowDown"),
			editorCallback: (editor: Editor) => this.moveListItem(editor, 1),
		});

		this.registerEditorExtension(dragHandles());
	}

	private async copySection(editor: Editor) {
		const section = findSection(
			(n) => editor.getLine(n),
			editor.lineCount(),
			editor.getCursor().line,
		);

		if (!section.text) {
			new Notice("Nothing to copy: the section is empty");
			return;
		}

		try {
			await navigator.clipboard.writeText(section.text);
			new Notice(
				section.heading === null
					? "Copied the text above the first heading"
					: `Copied section: ${section.heading || "(empty heading)"}`,
			);
		} catch (err) {
			console.error("section-list-tools: clipboard write failed", err);
			new Notice("Could not copy the section to the clipboard");
		}
	}

	/**
	 * Delete everything under the heading, leaving one empty line for the
	 * cursor. One transaction, so one undo step brings it all back.
	 */
	private clearSection(editor: Editor) {
		const body = findSectionBody(
			(n) => editor.getLine(n),
			editor.lineCount(),
			editor.getCursor().line,
		);

		if (!body) {
			new Notice("Nothing to clear: the section is empty");
			return;
		}

		editor.transaction({
			changes: [replaceLines(editor, body.from, body.to, "")],
			selection: { from: { line: body.from, ch: 0 } },
		});
		new Notice(
			body.heading === null
				? "Cleared the text above the first heading"
				: `Cleared section: ${body.heading || "(empty heading)"}`,
		);
	}

	/** Uncheck every checkbox in the list under the cursor, in one undo step. */
	private resetCheckboxes(editor: Editor) {
		const list = findListAt(
			(n) => editor.getLine(n),
			editor.lineCount(),
			editor.getCursor().line,
		);

		if (!list) {
			new Notice("Not in a list: put the cursor on a list item");
			return;
		}

		const boxes = checkedBoxes(list);
		if (!boxes.length) {
			new Notice("No checked checkboxes in this list");
			return;
		}

		editor.transaction({
			changes: boxes.map(({ line, ch }) => ({
				from: { line, ch },
				to: { line, ch: ch + 1 },
				text: " ",
			})),
		});
		new Notice(
			boxes.length === 1 ? "Reset 1 checkbox" : `Reset ${boxes.length} checkboxes`,
		);
	}

	/**
	 * Swap the item under the cursor, with its nested items, with its previous
	 * or next sibling. Stops at the first or last sibling.
	 */
	private moveListItem(editor: Editor, step: -1 | 1) {
		const cursor = editor.getCursor();
		const getLine = (n: number) => editor.getLine(n);
		const list = findListAt(getLine, editor.lineCount(), cursor.line);

		if (!list) {
			new Notice("Not in a list: put the cursor on a list item");
			return;
		}

		const index = itemAt(list, cursor.line);
		const position = siblingsOf(list, index).indexOf(index);
		const move = moveItem(getLine, list, index, position + step);
		if (!move) return;

		// The cursor keeps its place in the item's block. On a blank line after
		// the block, it goes to the block's last line.
		const item = list.items[index];
		const line = move.line + Math.min(cursor.line, item.end - 1) - item.line;
		const ch = Math.min(cursor.ch, move.lines[line - move.from].length);
		editor.transaction({
			changes: [replaceLines(editor, move.from, move.to, move.lines.join("\n"))],
			selection: { from: { line, ch } },
		});
	}
}
