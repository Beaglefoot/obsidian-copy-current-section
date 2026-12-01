import { describe, expect, it } from "vitest";
import { findSection, findSectionBody } from "../src/section";

/** Run findSection on a note given as lines, with the cursor on `line`. */
function section(lines: string[], line: number) {
	return findSection((n) => lines[n], lines.length, line);
}

function copied(lines: string[], line: number) {
	return section(lines, line).text;
}

describe("findSection: section bounds", () => {
	const note = [
		"# Big", // 0
		"big text", // 1
		"## A", // 2
		"a text", // 3
		"### A.1", // 4
		"a1 text", // 5
		"#### A.1.a", // 6
		"deep", // 7
		"### A.2", // 8
		"a2 text", // 9
		"## B", // 10
		"b text", // 11
	];

	it("includes subsections and stops at the next heading of the same level", () => {
		expect(copied(note, 3)).toBe(
			["## A", "a text", "### A.1", "a1 text", "#### A.1.a", "deep", "### A.2", "a2 text"].join("\n"),
		);
	});

	it("stops at a heading of a higher level", () => {
		const lines = ["## A", "a", "### A.1", "x", "# Top", "t"];
		expect(copied(lines, 3)).toBe("### A.1\nx");
	});

	it("runs to the end of the note when no later heading closes the section", () => {
		expect(copied(note, 0)).toBe(note.join("\n"));
		expect(copied(note, 11)).toBe("## B\nb text");
	});

	it("copies only the deepest section when it has no subsections", () => {
		expect(copied(note, 7)).toBe("#### A.1.a\ndeep");
	});

	it("treats the heading line itself as inside its section", () => {
		expect(copied(note, 4)).toBe(copied(note, 5));
	});

	it("reports the heading text and line range", () => {
		expect(section(note, 5)).toEqual({
			heading: "A.1",
			from: 4,
			to: 8,
			text: "### A.1\na1 text\n#### A.1.a\ndeep",
		});
	});
});

describe("findSection: text before the first heading", () => {
	it("copies from the top of the note down to the first heading", () => {
		const lines = ["intro", "more intro", "### Deep first", "x"];
		const result = section(lines, 1);
		expect(result.heading).toBeNull();
		expect(result.text).toBe("intro\nmore intro");
	});

	it("copies the whole note when it has no headings", () => {
		expect(copied(["a", "b"], 1)).toBe("a\nb");
	});

	it("skips the frontmatter", () => {
		const lines = ["---", "tags: test", "---", "", "intro", "", "# H", "x"];
		expect(copied(lines, 4)).toBe("intro");
	});

	it("treats the cursor inside the frontmatter as above the first heading", () => {
		const lines = ["---", "k: v", "---", "intro", "# H", "x"];
		expect(copied(lines, 1)).toBe("intro");
	});

	it("returns empty text when a heading follows the frontmatter directly", () => {
		const lines = ["---", "k: v", "---", "# H", "x"];
		expect(copied(lines, 1)).toBe("");
	});

	it("treats an unclosed frontmatter block as ordinary text", () => {
		const lines = ["---", "not closed", "# H", "x"];
		expect(copied(lines, 1)).toBe("---\nnot closed");
	});

	it("handles an empty note", () => {
		expect(section([], 0)).toEqual({ heading: null, from: 0, to: 0, text: "" });
	});
});

describe("findSection: what counts as a heading", () => {
	it("ignores # lines inside backtick and tilde code fences", () => {
		const lines = [
			"## A",
			"```python",
			"# comment",
			"```",
			"~~~",
			"# also code",
			"~~~",
			"after",
		];
		expect(copied(lines, 7)).toBe(lines.join("\n"));
	});

	it("needs a closing fence of the same character and at least the same length", () => {
		const lines = ["## A", "````", "```", "# still code", "~~~", "````", "# Real", "x"];
		expect(copied(lines, 3)).toBe(lines.slice(0, 6).join("\n"));
	});

	it("does not open a fence on a backtick line whose info string has a backtick", () => {
		const lines = ["# A", "``` not `a fence", "# B", "x"];
		expect(copied(lines, 3)).toBe("# B\nx");
	});

	it("does not treat tags or 7+ hashes as headings", () => {
		const lines = ["# A", "#tag", "####### seven", "x"];
		expect(copied(lines, 3)).toBe(lines.join("\n"));
	});

	it("accepts up to three spaces of indentation", () => {
		const lines = ["# A", "a", "   # B", "b", "    # code", "c"];
		expect(section(lines, 5).heading).toBe("B");
	});

	it("strips closing hashes from the heading text but keeps the line as written", () => {
		const result = section(["## Sub ##", "x"], 1);
		expect(result.heading).toBe("Sub");
		expect(result.text).toBe("## Sub ##\nx");
	});

	it("keeps a hash that is part of the heading text", () => {
		expect(section(["### C#", "x"], 1).heading).toBe("C#");
	});

	it("treats a bare # line as an empty heading", () => {
		const result = section(["#", "x"], 1);
		expect(result.heading).toBe("");
		expect(result.text).toBe("#\nx");
	});
});

describe("findSection: blank lines", () => {
	it("drops blank lines at the start and end of the copied text", () => {
		const lines = ["", "  ", "intro", "", "", "# H", "x", "", "  "];
		expect(copied(lines, 2)).toBe("intro");
		expect(copied(lines, 6)).toBe("# H\nx");
	});

	it("keeps blank lines inside the section", () => {
		expect(copied(["# H", "a", "", "b"], 1)).toBe("# H\na\n\nb");
	});
});

describe("findSectionBody", () => {
	function body(lines: string[], line: number) {
		return findSectionBody((n) => lines[n], lines.length, line);
	}

	it("takes everything under the heading, subsections included", () => {
		const lines = ["## A", "a", "### A.1", "x", "## B", "b"];
		expect(body(lines, 3)).toEqual({ heading: "A.1", from: 3, to: 4 });
		expect(body(lines, 1)).toEqual({ heading: "A", from: 1, to: 4 });
	});

	it("runs to the end of the note in the last section", () => {
		expect(body(["# A", "a", "", "b"], 0)).toEqual({ heading: "A", from: 1, to: 4 });
	});

	it("takes the text between the frontmatter and the first heading", () => {
		const lines = ["---", "k: v", "---", "intro", "# A", "a"];
		expect(body(lines, 3)).toEqual({ heading: null, from: 3, to: 4 });
	});

	it("takes the whole note when it has no headings", () => {
		expect(body(["a", "b"], 1)).toEqual({ heading: null, from: 0, to: 2 });
	});

	it("returns null when the section holds only blank lines", () => {
		expect(body(["# A", "", "  ", "# B"], 1)).toBeNull();
		expect(body(["# A"], 0)).toBeNull();
		expect(body(["", "# A", "a"], 0)).toBeNull();
	});
});
