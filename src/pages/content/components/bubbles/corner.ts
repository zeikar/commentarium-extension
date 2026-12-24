import { grow } from "./boxes";
import type { Bars } from "./bars";
import { type BubblePlace, placeBubble } from "./bubblePlacement";
import type { Box } from "./bubbleShape";
import type { BubbleSize } from "./bubbleSize";
import { headOf, type Slot } from "./crew";
import { alone, KEEPER_REACH, placeKeeper } from "./perch";
import { wordsAndControls } from "./placement";
import { survey } from "./survey";

const EDGE = 6; // px between a bubble and the edge of the window
const ROW = 100; // px, from the bottom of the window. The keeper is lower

/** The keeper's corner of the window, at the bottom left. */
export class Corner {
  slot?: Slot;

  private bubble?: Box;

  constructor(private readonly bars: Bars) {}

  /** Whether it had one until now. */
  leave(): boolean {
    if (!this.slot) return false;
    this.slot = undefined;
    this.close();
    return true;
  }

  /** After something has moved. Whether the keeper had to as well. */
  update(): boolean {
    const { innerHeight: height, scrollY } = window;
    const strip = { left: 0, right: KEEPER_REACH };
    const passing = survey(
      document.body,
      {
        ...strip,
        // What is further up never gets down to it.
        top: Math.max(-height, height - ROW - scrollY),
        bottom: height * 2,
      },
      true
    );
    const slot = placeKeeper(
      wordsAndControls(passing),
      this.bars.wordsIn({ ...strip, top: height - ROW, bottom: height }),
      height
    );
    if (JSON.stringify(slot) === JSON.stringify(this.slot)) return false;
    this.slot = slot;
    this.tellOthers();
    return true;
  }

  /**
   * Where its bubble opens: not over a word, nor over anyone else. Only when it
   * is asked does it open in any case, and then rather over a sidebar than over
   * what the reader scrolls by.
   */
  open(size: BubbleSize, taken: Box[], isAsked: boolean): BubblePlace | null {
    const { clientWidth: right } = document.documentElement;
    const all = { left: 0, top: 0, right, bottom: window.innerHeight };
    const passing = wordsAndControls(survey(document.body, all, true));
    const words = [...passing, ...this.bars.wordsIn(all)];
    const question = {
      sizes: [size],
      head: headOf(this.slot!),
      speaker: 0,
      crew: alone(this.slot!),
      sentence: [],
      pictures: [],
      solid: [], // whoever is under it steps aside
      view: grow(all, -EDGE),
      tools: null,
      isAsked,
    };
    let place = placeBubble({ ...question, words, solid: taken, strict: true });
    if (isAsked) {
      place ??=
        placeBubble({ ...question, words: passing, strict: true }) ??
        placeBubble({ ...question, words, strict: false });
    }
    this.bubble = place?.box;
    this.tellOthers();
    return place;
  }

  close(): void {
    this.bubble = undefined;
    this.tellOthers();
  }

  private tellOthers(): void {
    this.bars.own = [this.slot?.box, this.bubble].flatMap((box) => box ?? []);
  }
}
