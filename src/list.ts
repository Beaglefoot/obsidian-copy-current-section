import { frontmatterEnd } from "./section";

export interface ListItem {
	/** Line of the item's marker. */
	line: number;
	/** Indent of the marker in columns, with tabs to the next multiple of 4. */
	indent: number;
	/** The checkbox's status character and its column, or null. */
	checkbox: { status: string; ch: number } | null;
	/** Index in `List.items` of the parent item, or -1 at the top level. */
	parent: number;
	/**
	 * Line after the item's block: the item, its nested items and its
	 * continuation lines. Blank lines at the end of the block are left out.
	 */
	end: number;
}

export interface List {
	/** First line of the list. */
	from: number;
	/** Line after the list's last non-blank line. */
	to: number;
	items: ListItem[];
}

const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])(?=[ \t]|$)/;
const CHECKBOX = /^([ \t]+)\[([^\]])\](?=[ \t]|$)/;
const THEMATIC_BREAK = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const FENCE_OPEN = /^[ \t]*(`{3,}|~{3,})(.*)$/;
const FENCE_CLOSE = /^[ \t]*(`{3,}|~{3,})[ \t]*$/;

/** Width of leading whitespace in columns, with tabs to the next multiple of 4. */
function indentWidth(whitespace: string) {
	let width = 0;
	for (const c of whitespace) width = c === "\t" ? width - (width % 4) + 4 : width + 1;
	return width;
}

/** Whether a line looks like the start of a list item, ignoring its context. */
export function isItemLine(line: string) {
	return ITEM.test(line) && !THEMATIC_BREAK.test(line);
}

/**
 * Find every list in the note. A list is a run of items with their nested
 * items and continuation lines: lines indented deeper than the list's
 * shallowest item, and whole fenced code blocks that start inside an item.
 * Blank lines between items don't end a list; the first other line indented
 * no deeper than the list does. Frontmatter and lines inside fenced code blocks
 * outside lists are never items.
 */
export function findLists(
	getLine: (n: number) => string,
	lineCount: number,
): List[] {
	const lists: List[] = [];
	let list: { from: number; base: number; last: number; items: ListItem[] } | null = null;
	let fence: { char: string; length: number } | null = null;

	const close = () => {
		if (list) lists.push(finishList(getLine, list.from, list.last + 1, list.items));
		list = null;
	};

	for (let n = frontmatterEnd(getLine, lineCount); n < lineCount; n++) {
		const line = getLine(n);

		if (fence) {
			const end = FENCE_CLOSE.exec(line);
			if (end && end[1][0] === fence.char && end[1].length >= fence.length) {
				fence = null;
			}
			if (list) list.last = n;
			continue;
		}

		if (!line.trim()) continue;

		const indent = indentWidth(/^[ \t]*/.exec(line)![0]);
		const open = FENCE_OPEN.exec(line);
		const opensFence = open !== null && !(open[1][0] === "`" && open[2].includes("`"));
		const isItem =
			!opensFence && isItemLine(line) && (list !== null || indent <= 3);

		if (list && !isItem && indent <= list.base) close();

		if (opensFence) {
			fence = { char: open![1][0], length: open![1].length };
			if (list) list.last = n;
			continue;
		}

		if (isItem) {
			if (!list) list = { from: n, base: indent, last: n, items: [] };
			list.base = Math.min(list.base, indent);
			list.last = n;
			list.items.push(parseItem(line, n, indent));
		} else if (list) {
			list.last = n;
		}
	}

	close();
	return lists;
}

function parseItem(line: string, n: number, indent: number): ListItem {
	const marker = ITEM.exec(line)!;
	const markerEnd = marker[0].length;
	const box = CHECKBOX.exec(line.slice(markerEnd));
	return {
		line: n,
		indent,
		checkbox: box ? { status: box[2], ch: markerEnd + box[1].length + 1 } : null,
		parent: -1,
		end: n + 1,
	};
}

/** Fill in each item's parent and the end of its block. */
function finishList(
	getLine: (n: number) => string,
	from: number,
	to: number,
	items: ListItem[],
): List {
	const open: number[] = [];
	items.forEach((item, i) => {
		while (open.length && items[open[open.length - 1]].indent >= item.indent) open.pop();
		item.parent = open.length ? open[open.length - 1] : -1;
		open.push(i);

		const next = items.find((other, j) => j > i && other.indent <= item.indent);
		let end = next ? next.line : to;
		while (end - 1 > item.line && !getLine(end - 1).trim()) end--;
		item.end = end;
	});
	return { from, to, items };
}

/** The list that holds `line`, or null. */
export function findListAt(
	getLine: (n: number) => string,
	lineCount: number,
	line: number,
): List | null {
	return findLists(getLine, lineCount).find((l) => l.from <= line && line < l.to) ?? null;
}

/** Index of the item whose block holds `line`: the nearest item at or above it. */
export function itemAt(list: List, line: number): number {
	let index = -1;
	list.items.forEach((item, i) => {
		if (item.line <= line) index = i;
	});
	return index;
}

/** Checkboxes with any status but blank: where to write a space to reset them. */
export function checkedBoxes(list: List): { line: number; ch: number }[] {
	return list.items
		.filter((item) => item.checkbox && item.checkbox.status !== " ")
		.map((item) => ({ line: item.line, ch: item.checkbox!.ch }));
}

/** New text for lines `from` to `to` (exclusive) after a move. */
export interface Move {
	from: number;
	to: number;
	lines: string[];
	/** Line of the moved item after the move. */
	line: number;
}

const NUMBER = /^([ \t]*)(\d{1,9})(?=[.)])/;

/** Indexes of the items that share the item's parent, in order, the item included. */
export function siblingsOf(list: List, index: number): number[] {
	const parent = list.items[index].parent;
	return list.items.flatMap((item, i) => (item.parent === parent ? [i] : []));
}

/**
 * Move an item, with its nested items and continuation lines, to position
 * `target` among its siblings. The blank lines between siblings stay where
 * they are, and numbered siblings are renumbered from the first one's number.
 * Returns null when the item would not move.
 */
export function moveItem(
	getLine: (n: number) => string,
	list: List,
	index: number,
	target: number,
): Move | null {
	const siblings = siblingsOf(list, index).map((i) => list.items[i]);
	const from = siblings.indexOf(list.items[index]);
	if (target === from || target < 0 || target >= siblings.length) return null;

	const lines = (a: number, b: number) =>
		Array.from({ length: b - a }, (_, k) => getLine(a + k));
	const blocks = siblings.map((item) => lines(item.line, item.end));
	const gaps = siblings.slice(1).map((item, k) => lines(siblings[k].end, item.line));

	const order = siblings.map((_, k) => k);
	order.splice(from, 1);
	order.splice(target, 0, from);

	const firstNumber = NUMBER.exec(blocks[0][0]);
	let number = firstNumber ? Number(firstNumber[2]) : 1;

	const out: string[] = [];
	let line = -1;
	order.forEach((k, position) => {
		const block = [...blocks[k]];
		if (NUMBER.test(block[0])) {
			block[0] = block[0].replace(NUMBER, (_, indent: string) => indent + number++);
		}
		if (k === from) line = siblings[0].line + out.length;
		out.push(...block);
		if (position < gaps.length) out.push(...gaps[position]);
	});

	return {
		from: siblings[0].line,
		to: siblings[siblings.length - 1].end,
		lines: out,
		line,
	};
}
