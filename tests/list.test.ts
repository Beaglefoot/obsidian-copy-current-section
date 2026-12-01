import { describe, expect, it } from "vitest";
import { checkedBoxes, findListAt, findLists, itemAt } from "../src/list";

function lists(lines: string[]) {
	return findLists((n) => lines[n], lines.length);
}

function listAt(lines: string[], line: number) {
	return findListAt((n) => lines[n], lines.length, line);
}

/** Lines of each list, as `[from, to)` pairs. */
function bounds(lines: string[]) {
	return lists(lines).map((l) => [l.from, l.to]);
}

describe("findLists: list bounds", () => {
	it("runs from the first item to the last non-blank line", () => {
		expect(bounds(["intro", "- a", "- b", "", "after"])).toEqual([[1, 3]]);
	});

	it("keeps blank lines between items inside the list", () => {
		expect(bounds(["- a", "", "- b", "", ""])).toEqual([[0, 3]]);
	});

	it("includes nested items and indented continuation lines", () => {
		const note = ["- a", "  more a", "    - a.1", "", "  still a", "- b", "text"];
		expect(bounds(note)).toEqual([[0, 6]]);
	});

	it("ends at a line indented no deeper than the list", () => {
		expect(bounds(["- a", "para", "- b"])).toEqual([[0, 1], [2, 3]]);
		expect(bounds(["- a", "# H", "- b"])).toEqual([[0, 1], [2, 3]]);
	});

	it("handles bullets, numbers and checkboxes alike", () => {
		expect(bounds(["* a", "+ b", "1. c", "2) d", "- [ ] e"])).toEqual([[0, 5]]);
	});

	it("does not take thematic breaks or bare markers in words for items", () => {
		expect(bounds(["- - -", "* * *", "-a", "1.a", "#tag"])).toEqual([]);
	});

	it("does not start a list at an item indented four columns or more", () => {
		expect(bounds(["    - code"])).toEqual([]);
		expect(bounds(["\t- code"])).toEqual([]);
	});

	it("skips the frontmatter", () => {
		expect(bounds(["---", "tags:", "  - a", "---", "- b"])).toEqual([[4, 5]]);
	});

	it("ignores items inside code fences outside lists", () => {
		expect(bounds(["```", "- a", "```", "~~~", "- [x] b", "~~~"])).toEqual([]);
	});

	it("keeps a code fence that starts inside an item in the list", () => {
		const note = ["- a", "  ```", "- not an item", "  ```", "- b"];
		const [list] = lists(note);
		expect([list.from, list.to]).toEqual([0, 5]);
		expect(list.items.map((i) => i.line)).toEqual([0, 4]);
	});

	it("ends the list at a code fence that is not indented into an item", () => {
		expect(bounds(["- a", "```", "- x", "```"])).toEqual([[0, 1]]);
	});
});

describe("findLists: items", () => {
	const note = [
		"- a", // 0
		"  - a.1", // 1
		"    text", // 2
		"", // 3
		"  - a.2", // 4
		"- b", // 5
		"", // 6
		"- c", // 7
	];
	const [list] = lists(note);

	it("links nested items to their parents", () => {
		expect(list.items.map((i) => i.parent)).toEqual([-1, 0, 0, -1, -1]);
	});

	it("ends each block before the next item at the same or a lower indent", () => {
		expect(list.items.map((i) => [i.line, i.end])).toEqual([
			[0, 5],
			[1, 3],
			[4, 5],
			[5, 6],
			[7, 8],
		]);
	});

	it("counts a tab as indenting to the next multiple of four", () => {
		const [tabbed] = lists(["- a", "\t- b", "  \t- c"]);
		expect(tabbed.items.map((i) => i.indent)).toEqual([0, 4, 4]);
		expect(tabbed.items.map((i) => i.parent)).toEqual([-1, 0, 0]);
	});

	it("finds the item at or above a line", () => {
		expect(itemAt(list, 2)).toBe(1);
		expect(itemAt(list, 3)).toBe(1);
		expect(itemAt(list, 6)).toBe(3);
	});
});

describe("findListAt", () => {
	const note = ["# H", "- a", "- b", "", "text", "1. c"];

	it("finds the list holding the line", () => {
		expect(listAt(note, 2)?.from).toBe(1);
		expect(listAt(note, 5)?.from).toBe(5);
	});

	it("returns null outside lists", () => {
		expect(listAt(note, 0)).toBeNull();
		expect(listAt(note, 3)).toBeNull();
		expect(listAt(note, 4)).toBeNull();
	});
});

describe("checkedBoxes", () => {
	function checked(lines: string[], line = 0) {
		return checkedBoxes(listAt(lines, line)!);
	}

	it("finds every checkbox with a non-blank status, nested ones included", () => {
		const note = ["- [x] a", "- [ ] b", "  - [X] b.1", "- [-] c", "- [/] d"];
		expect(checked(note)).toEqual([
			{ line: 0, ch: 3 },
			{ line: 2, ch: 5 },
			{ line: 3, ch: 3 },
			{ line: 4, ch: 3 },
		]);
	});

	it("finds checkboxes after numbers and other bullets", () => {
		expect(checked(["1. [x] a", "* [x] b", "10) [x] c"])).toEqual([
			{ line: 0, ch: 4 },
			{ line: 1, ch: 3 },
			{ line: 2, ch: 5 },
		]);
	});

	it("accepts a checkbox with no text after it", () => {
		expect(checked(["- [x]"])).toEqual([{ line: 0, ch: 3 }]);
	});

	it("ignores brackets that are not a checkbox", () => {
		expect(checked(["- [x]text", "- a [x] b", "- [[link]]", "- [xx] c"])).toEqual([]);
	});

	it("only looks at the current list", () => {
		const note = ["- [x] a", "", "para", "- [x] b"];
		expect(checked(note, 3)).toEqual([{ line: 3, ch: 3 }]);
	});

	it("leaves checkboxes in code fences inside items alone", () => {
		const note = ["- [x] a", "  ```", "  - [x] code", "  ```"];
		expect(checked(note)).toEqual([{ line: 0, ch: 3 }]);
	});
});
