import { EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view";
import { setIcon } from "obsidian";
import { findListAt, List, moveItem, siblingsOf } from "./list";

/** Width of a grip, which is also its touch target, in px. */
const GRIP_WIDTH = 20;
/** Space between a grip and its item's marker or fold arrow, in px. */
const GRIP_GAP = 2;
/** How long grips stay up after they were last shown or used, in ms. */
const HIDE_AFTER_MS = 5000;
/** How far a tap may wander and still count as a tap, in px. */
const TAP_SLOP = 8;
/** How long a tap may last, in ms. */
const TAP_MS = 500;
/** Height of the bands at the top and bottom of the editor that scroll it, in px. */
const SCROLL_BAND = 48;
/** Fastest auto-scroll, in px per frame. */
const SCROLL_SPEED = 14;

interface Drag {
	list: List;
	/** Index of the dragged item in `list.items`. */
	index: number;
	/** The dragged item's siblings, as indexes in `list.items`, itself included. */
	siblings: number[];
	/** Position of the dragged item among its siblings. */
	position: number;
	/** Where the item would land: before sibling `slot`, or null for nowhere. */
	slot: number | null;
	x: number;
	y: number;
	highlight: HTMLElement;
	marker: HTMLElement;
	frame: number;
	/** Where the gesture's events go: the grip for touch, the document for the mouse. */
	target: EventTarget;
}

interface GripPlace {
	index: number;
	left: number;
	top: number;
	height: number;
}

/**
 * Drag handles for list items: six-dot grips just left of each item's marker.
 * A tap left of a list, or the mouse passing there, shows the grips of every
 * item in that list. Pressing a grip picks its item up, and dragging moves it
 * among its siblings with its nested items. The drop is one transaction, so
 * one undo step. Grips hide on a tap elsewhere, on any edit, or a few seconds
 * after they were last shown or used.
 */
export function dragHandles() {
	return ViewPlugin.fromClass(
		class {
			private readonly grips: Grips;
			constructor(view: EditorView) {
				this.grips = new Grips(view);
			}
			update(update: ViewUpdate) {
				this.grips.update(update);
			}
			destroy() {
				this.grips.destroy();
			}
		},
	);
}

class Grips {
	/** The list whose grips are up, or null. */
	private list: List | null = null;
	/** Holds the grips, at the scroller's origin, so they scroll with the text. */
	private readonly box: HTMLElement;
	private hideTimer: number | null = null;
	private tap: { x: number; y: number; time: number } | null = null;
	private drag: Drag | null = null;
	/** Set while our own drop changes the document, so the grips stay up. */
	private dropping = false;

	constructor(private readonly view: EditorView) {
		this.box = view.scrollDOM.createDiv();
		Object.assign(this.box.style, { position: "absolute", top: "0", left: "0" });

		view.dom.addEventListener("touchstart", this.onTouchStart, { passive: true });
		view.dom.addEventListener("touchend", this.onTouchEnd, { passive: false });
		view.dom.addEventListener("mousemove", this.onMouseMove);
		document.addEventListener("pointerdown", this.onPointerDown, true);
	}

	update(update: ViewUpdate) {
		if (update.docChanged && !this.dropping) {
			this.endDrag(); // someone typed: drop nothing and get out of the way
			this.hide();
		} else if (this.list && !this.drag && (update.viewportChanged || update.geometryChanged)) {
			this.render();
		}
	}

	destroy() {
		this.endDrag();
		this.hide();
		const dom = this.view.dom;
		dom.removeEventListener("touchstart", this.onTouchStart);
		dom.removeEventListener("touchend", this.onTouchEnd);
		dom.removeEventListener("mousemove", this.onMouseMove);
		document.removeEventListener("pointerdown", this.onPointerDown, true);
		this.box.remove();
	}

	// Showing and hiding.

	/**
	 * The list whose left side holds this point: the point is on a line of the
	 * list, left of where that line's text starts. Null anywhere else.
	 */
	private listLeftOf(x: number, y: number): List | null {
		const view = this.view;
		const rect = view.scrollDOM.getBoundingClientRect();
		if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;

		const block = view.lineBlockAtHeight(y - view.documentTop);
		if (y > block.bottom + view.documentTop) return null;
		const line = view.state.doc.lineAt(block.from);
		const start = view.coordsAtPos(line.from + /^[ \t]*/.exec(line.text)![0].length, 1);
		if (!start || x >= start.left) return null;

		const n = line.number - 1;
		if (this.list && this.list.from <= n && n < this.list.to) return this.list;
		const doc = view.state.doc;
		return findListAt((k) => doc.line(k + 1).text, doc.lines, n);
	}

	private show(list: List) {
		if (list !== this.list) {
			this.list = list;
			this.render();
		}
		this.hideLater();
	}

	private hide() {
		if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
		this.hideTimer = null;
		this.list = null;
		this.box.empty();
	}

	private hideLater() {
		if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
		this.hideTimer = window.setTimeout(() => {
			this.hideTimer = null;
			if (!this.drag) this.hide();
		}, HIDE_AFTER_MS);
	}

	/** Place a grip left of each item's marker, and left of its fold arrow. */
	private render() {
		this.view.requestMeasure({
			key: this,
			read: (view) => {
				const list = this.list;
				if (!list) return [];
				const rect = view.scrollDOM.getBoundingClientRect();
				const doc = view.state.doc;
				const places: GripPlace[] = [];

				list.items.forEach((item, index) => {
					if (item.line >= doc.lines) return;
					const line = doc.line(item.line + 1);
					const marker = view.coordsAtPos(line.from + /^[ \t]*/.exec(line.text)![0].length, 1);
					if (!marker) return; // outside the rendered part of the note

					let left = marker.left;
					const dom = view.domAtPos(line.from).node;
					const lineEl = (dom instanceof Element ? dom : dom.parentElement)?.closest(".cm-line");
					const fold = lineEl?.querySelector(".cm-fold-indicator")?.getBoundingClientRect();
					if (fold && fold.width > 0) left = Math.min(left, fold.left);

					const height = Math.max(marker.bottom - marker.top, view.defaultLineHeight);
					const middle = (marker.top + marker.bottom) / 2;
					places.push({
						index,
						left: Math.max(0, left - rect.left + view.scrollDOM.scrollLeft - GRIP_GAP - GRIP_WIDTH),
						top: middle - height / 2 - rect.top + view.scrollDOM.scrollTop,
						height,
					});
				});
				return places;
			},
			write: (places) => {
				const grips = Array.from(this.box.children) as HTMLElement[];
				places.forEach((place, k) => {
					const grip = grips[k] ?? this.createGrip();
					grip.dataset.index = String(place.index);
					Object.assign(grip.style, {
						left: `${place.left}px`,
						top: `${place.top}px`,
						height: `${place.height}px`,
					});
				});
				grips.slice(places.length).forEach((grip) => grip.remove());
			},
		});
	}

	private createGrip() {
		const grip = this.box.createDiv();
		setIcon(grip, "grip-vertical");
		Object.assign(grip.style, {
			position: "absolute",
			width: `${GRIP_WIDTH}px`,
			display: "flex",
			alignItems: "center",
			justifyContent: "center",
			color: "var(--text-faint)",
			cursor: "grab",
			touchAction: "none",
		});
		grip.style.setProperty("--icon-size", "16px");
		grip.addEventListener("touchstart", this.onGripTouchStart, { passive: false });
		grip.addEventListener("mousedown", this.onGripMouseDown);
		return grip;
	}

	// A tap left of a list shows its grips; the mouse only has to pass there.

	private onTouchStart = (e: TouchEvent) => {
		const touch = e.touches[0];
		this.tap = e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY, time: e.timeStamp } : null;
	};

	private onTouchEnd = (e: TouchEvent) => {
		const tap = this.tap;
		this.tap = null;
		const touch = e.changedTouches[0];
		if (!tap || this.drag || e.timeStamp - tap.time > TAP_MS) return;
		if (Math.hypot(touch.clientX - tap.x, touch.clientY - tap.y) > TAP_SLOP) return;
		const list = this.listLeftOf(touch.clientX, touch.clientY);
		if (!list) return;
		e.preventDefault(); // show the grips without moving the cursor or raising the keyboard
		this.show(list);
	};

	private onMouseMove = (e: MouseEvent) => {
		if (this.drag || e.buttons !== 0) return;
		const list = this.listLeftOf(e.clientX, e.clientY);
		if (list) this.show(list);
	};

	/** A press anywhere but on a grip or left of a list hides the grips. */
	private onPointerDown = (e: PointerEvent) => {
		if (!this.list || this.drag) return;
		if (e.target instanceof Node && this.box.contains(e.target)) return;
		if (!this.listLeftOf(e.clientX, e.clientY)) this.hide();
	};

	// Dragging by a grip.

	private onGripTouchStart = (e: TouchEvent) => {
		e.preventDefault();
		e.stopPropagation();
		if (this.drag || e.touches.length !== 1) return;
		const grip = e.currentTarget as HTMLElement;
		const touch = e.touches[0];
		// Touch events keep going to the grip even once it is taken out of the
		// page, so listen on the grip itself.
		if (this.startDrag(Number(grip.dataset.index), touch.clientX, touch.clientY, grip)) {
			grip.addEventListener("touchmove", this.onDragTouchMove, { passive: false });
			grip.addEventListener("touchend", this.onDragTouchEnd, { passive: false });
			grip.addEventListener("touchcancel", this.onDragTouchCancel);
			navigator.vibrate?.(10);
		}
	};

	private onDragTouchMove = (e: TouchEvent) => {
		e.preventDefault();
		e.stopPropagation(); // no scrolling, no sidebar swipe
		if (!this.drag) return;
		this.drag.x = e.touches[0].clientX;
		this.drag.y = e.touches[0].clientY;
	};

	private onDragTouchEnd = (e: TouchEvent) => {
		e.preventDefault();
		e.stopPropagation();
		this.drop();
		this.endDrag();
	};

	private onDragTouchCancel = () => this.endDrag();

	private onGripMouseDown = (e: MouseEvent) => {
		if (e.button !== 0 || this.drag) return;
		e.preventDefault();
		e.stopPropagation();
		const grip = e.currentTarget as HTMLElement;
		if (this.startDrag(Number(grip.dataset.index), e.clientX, e.clientY, document)) {
			document.addEventListener("mousemove", this.onDragMouseMove);
			document.addEventListener("mouseup", this.onDragMouseUp);
		}
	};

	private onDragMouseMove = (e: MouseEvent) => {
		if (!this.drag) return;
		this.drag.x = e.clientX;
		this.drag.y = e.clientY;
	};

	private onDragMouseUp = () => {
		this.drop();
		this.endDrag();
	};

	/** Pick up an item of the shown list. */
	private startDrag(index: number, x: number, y: number, target: EventTarget): boolean {
		const list = this.list;
		if (!list || !list.items[index]) return false;
		if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
		this.hideTimer = null;

		const siblings = siblingsOf(list, index);
		this.drag = {
			list,
			index,
			siblings,
			position: siblings.indexOf(index),
			slot: null,
			x,
			y,
			highlight: overlay("var(--text-selection)", "0.6"),
			marker: overlay("var(--interactive-accent)", "1"),
			frame: 0,
			target,
		};
		// Fade the grips rather than hide them: the grip a touch started on has to
		// stay rendered for its touch events to keep coming.
		this.box.style.opacity = "0";
		setDragging(true);
		this.frame();
		return true;
	}

	/** End the drag, if any, without moving anything; the grips come back. */
	private endDrag() {
		const drag = this.drag;
		if (!drag) return;
		this.drag = null;
		cancelAnimationFrame(drag.frame);
		drag.highlight.remove();
		drag.marker.remove();
		setDragging(false);

		drag.target.removeEventListener("touchmove", this.onDragTouchMove as EventListener);
		drag.target.removeEventListener("touchend", this.onDragTouchEnd as EventListener);
		drag.target.removeEventListener("touchcancel", this.onDragTouchCancel);
		drag.target.removeEventListener("mousemove", this.onDragMouseMove as EventListener);
		drag.target.removeEventListener("mouseup", this.onDragMouseUp);

		this.box.style.opacity = "";
		if (this.list) {
			this.render();
			this.hideLater();
		}
	}

	/** Each frame: scroll near the edges, pick the slot, place the overlays. */
	private frame = () => {
		const drag = this.drag;
		if (!drag) return;
		const view = this.view;
		const rect = view.scrollDOM.getBoundingClientRect();

		if (drag.y < rect.top + SCROLL_BAND) {
			view.scrollDOM.scrollTop -= scrollStep(rect.top + SCROLL_BAND - drag.y);
		} else if (drag.y > rect.bottom - SCROLL_BAND) {
			view.scrollDOM.scrollTop += scrollStep(drag.y - (rect.bottom - SCROLL_BAND));
		}

		const { items } = drag.list;
		const siblings = drag.siblings.map((i) => items[i]);
		const item = items[drag.index];
		// Slot k sits at the top of sibling k; the last slot under the last one.
		const slots = siblings.map((s) => this.lineTop(s.line));
		slots.push(this.lineBottom(siblings[siblings.length - 1].end - 1));

		const reach = view.defaultLineHeight * 2;
		const inside =
			drag.x >= rect.left &&
			drag.x <= rect.right &&
			drag.y >= slots[0] - reach &&
			drag.y <= slots[slots.length - 1] + reach;
		drag.slot = inside ? nearest(slots, drag.y) : null;

		const content = view.contentDOM.getBoundingClientRect();
		place(drag.highlight, content.left, content.width, this.lineTop(item.line),
			this.lineBottom(item.end - 1), rect);
		if (drag.slot === null) {
			drag.marker.style.display = "none";
		} else {
			const y = slots[drag.slot];
			place(drag.marker, content.left, content.width, y - 1, y + 1, rect);
		}

		drag.frame = requestAnimationFrame(this.frame);
	};

	private lineTop(line: number) {
		const pos = this.view.state.doc.line(line + 1).from;
		return this.view.lineBlockAt(pos).top + this.view.documentTop;
	}

	private lineBottom(line: number) {
		const pos = this.view.state.doc.line(line + 1).from;
		return this.view.lineBlockAt(pos).bottom + this.view.documentTop;
	}

	/**
	 * Move the item to the chosen slot, if that moves it at all, and keep the
	 * grips up for the list as it now reads.
	 */
	private drop() {
		const drag = this.drag;
		if (!drag || drag.slot === null) return;
		const target = drag.slot > drag.position ? drag.slot - 1 : drag.slot;
		const before = this.view.state.doc;
		const move = moveItem((n) => before.line(n + 1).text, drag.list, drag.index, target);
		if (!move) return;

		this.dropping = true;
		try {
			this.view.dispatch({
				changes: {
					from: before.line(move.from + 1).from,
					to: before.line(move.to).to,
					insert: move.lines.join("\n"),
				},
				userEvent: "move.drop",
			});
		} finally {
			this.dropping = false;
		}
		const doc = this.view.state.doc;
		this.list = findListAt((n) => doc.line(n + 1).text, doc.lines, move.line);
	}
}

function scrollStep(depth: number) {
	return Math.ceil(Math.min(1, depth / SCROLL_BAND) * SCROLL_SPEED);
}

/** Index of the value closest to `y`. */
function nearest(values: number[], y: number) {
	let best = 0;
	values.forEach((v, i) => {
		if (Math.abs(v - y) < Math.abs(values[best] - y)) best = i;
	});
	return best;
}

function overlay(color: string, opacity: string) {
	const el = document.body.createDiv();
	Object.assign(el.style, {
		position: "fixed",
		pointerEvents: "none",
		zIndex: "var(--layer-popover)",
		background: color,
		opacity,
		borderRadius: "var(--radius-s)",
		display: "none",
	});
	return el;
}

/** Show an overlay over the given span, clipped to the editor's box. */
function place(
	el: HTMLElement,
	left: number,
	width: number,
	top: number,
	bottom: number,
	clip: DOMRect,
) {
	top = Math.max(top, clip.top);
	bottom = Math.min(bottom, clip.bottom);
	if (bottom <= top) {
		el.style.display = "none";
		return;
	}
	Object.assign(el.style, {
		display: "block",
		left: `${left}px`,
		width: `${width}px`,
		top: `${top}px`,
		height: `${bottom - top}px`,
	});
}

/** While dragging: grabbing cursor, and no text selection or iOS callouts. */
function setDragging(on: boolean) {
	const style = document.body.style;
	style.cursor = on ? "grabbing" : "";
	style.userSelect = on ? "none" : "";
	style.setProperty("-webkit-user-select", on ? "none" : "");
	style.setProperty("-webkit-touch-callout", on ? "none" : "");
}
