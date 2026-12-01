import { addIcon, Editor, EditorChange, Notice, Plugin } from "obsidian";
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
};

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
}
