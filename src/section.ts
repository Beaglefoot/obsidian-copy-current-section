export interface Section {
	/** Heading text without `#` marks; null for text before the first heading. */
	heading: string | null;
	/** First line of the section, inclusive. */
	from: number;
	/** Line after the section: the next same-or-higher heading, or the line count. */
	to: number;
	/** Section lines, with leading and trailing blank lines dropped. */
	text: string;
}

interface Heading {
	line: number;
	level: number;
	text: string;
}

const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;
const CLOSING_HASHES = /(?:^|[ \t]+)#+[ \t]*$/;
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

/**
 * Find the section the cursor is in: from the nearest heading at or above
 * `cursorLine` up to the next heading of the same or a higher level (fewer
 * `#`), or the end of the note, so subsections are included. With no heading
 * above, the section runs from the top of the note, after the YAML
 * frontmatter, to the first heading. Lines inside frontmatter and fenced code
 * blocks are never headings.
 */
export function findSection(
	getLine: (n: number) => string,
	lineCount: number,
	cursorLine: number,
): Section {
	const bodyStart = frontmatterEnd(getLine, lineCount);
	const headings = collectHeadings(getLine, lineCount, bodyStart);

	let above = -1;
	while (
		above + 1 < headings.length &&
		headings[above + 1].line <= cursorLine
	) {
		above++;
	}

	const from = above >= 0 ? headings[above].line : bodyStart;
	const level = above >= 0 ? headings[above].level : 0;
	const next = headings.find(
		(h, i) => i > above && (level === 0 || h.level <= level),
	);
	const to = next?.line ?? lineCount;

	const lines: string[] = [];
	for (let n = from; n < to; n++) lines.push(getLine(n));
	while (lines.length && !lines[0].trim()) lines.shift();
	while (lines.length && !lines[lines.length - 1].trim()) lines.pop();

	return {
		heading: above >= 0 ? headings[above].text : null,
		from,
		to,
		text: lines.join("\n"),
	};
}

/** Line after the closing `---` of the frontmatter, or 0 if there is none. */
export function frontmatterEnd(getLine: (n: number) => string, lineCount: number) {
	if (lineCount === 0 || getLine(0).trimEnd() !== "---") return 0;
	for (let n = 1; n < lineCount; n++) {
		if (getLine(n).trimEnd() === "---") return n + 1;
	}
	return 0; // unclosed: not frontmatter
}

function collectHeadings(
	getLine: (n: number) => string,
	lineCount: number,
	start: number,
): Heading[] {
	const headings: Heading[] = [];
	let fence: { char: string; length: number } | null = null;

	for (let n = start; n < lineCount; n++) {
		const line = getLine(n);

		if (fence) {
			const close = FENCE_CLOSE.exec(line);
			if (
				close &&
				close[1][0] === fence.char &&
				close[1].length >= fence.length
			) {
				fence = null;
			}
			continue;
		}

		const open = FENCE_OPEN.exec(line);
		if (open && !(open[1][0] === "`" && open[2].includes("`"))) {
			fence = { char: open[1][0], length: open[1].length };
			continue;
		}

		const heading = ATX_HEADING.exec(line);
		if (heading) {
			const text = (heading[2] ?? "").replace(CLOSING_HASHES, "").trim();
			headings.push({ line: n, level: heading[1].length, text });
		}
	}

	return headings;
}

/** Lines to clear: replace lines `from` to `to` (exclusive) with one empty line. */
export interface SectionBody {
	/** Heading text of the section; null for text before the first heading. */
	heading: string | null;
	from: number;
	to: number;
}

/**
 * Find what clearing the section under the cursor removes: everything under
 * its heading, subsections included, so the same lines that copying takes,
 * minus the heading line. With no heading above the cursor, that is the text
 * between the frontmatter and the first heading. Returns null when there is
 * nothing but blank lines to remove.
 */
export function findSectionBody(
	getLine: (n: number) => string,
	lineCount: number,
	cursorLine: number,
): SectionBody | null {
	const section = findSection(getLine, lineCount, cursorLine);
	const from = section.heading === null ? section.from : section.from + 1;

	for (let n = from; n < section.to; n++) {
		if (getLine(n).trim()) {
			return { heading: section.heading, from, to: section.to };
		}
	}
	return null;
}
