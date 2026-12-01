import { addIcon, Editor, Notice, Plugin } from "obsidian";
import { findSection } from "./section";

const ICON_ID = "section-list-tools-copy-section";

/**
 * Lucide's `copy` icon with a section in the front page: a thicker heading
 * line over two text lines. Drawn on Lucide's 24-unit grid and scaled to the
 * 100-unit viewBox that `addIcon` expects; the strokes follow the theme's
 * icon stroke width.
 */
const ICON_SVG = `<g transform="scale(4.1666667)" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
	<rect x="8" y="8" width="14" height="14" rx="2" ry="2"/>
	<path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
	<path d="M11.5 12h5" style="stroke-width: calc(var(--icon-stroke) * 1.7)"/>
	<path d="M11.5 15.5h7"/>
	<path d="M11.5 18.5h5"/>
</g>`;

export default class SectionListToolsPlugin extends Plugin {
	async onload() {
		addIcon(ICON_ID, ICON_SVG);

		this.addCommand({
			id: "copy-section",
			name: "Copy current section",
			icon: ICON_ID,
			editorCallback: (editor: Editor) => this.copySection(editor),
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
}
