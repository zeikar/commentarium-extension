import {
  type ComponentType,
  type ReactNode,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import type { CommentAnchor } from "@pages/background/bubbles/api";
import { buildTextIndex, resolveAnchor } from "./anchor";
import type { Box } from "./bubbleShape";
import { type Crowd, findCrowds, isNew } from "./groups";
import { isOnDark, setHighlight } from "./highlights";
import {
  type AddPosted,
  type PageComment,
  usePageBubbles,
} from "./usePageBubbles";
import {
  OWN_ROOTS,
  type SelectedQuote,
  useSelectedQuote,
} from "./useSelectedQuote";

const PASS_DELAY_MS = 1000;
// A pass over a very long page blocks it for a while. On one that never rests
// the next pass waits this many times as long, so 5% of the time at most.
const PASS_REST_FACTOR = 20;
const FLASH_MS = 2000;

// Most pages never need them, so each is in a chunk of its own.
const loadStage = () => withVoice(import("./stage"));
const loadSelectionButton = () => withVoice(import("./selectionButton"));
const loadComposer = () => withVoice(import("./composer"));

/** Words are only laid out in the font that they are measured in. */
async function withVoice<Module>(chunk: Promise<Module>): Promise<Module> {
  const voice = import("./voice").then(({ voice }) => voice);
  return (await Promise.all([chunk, voice]))[0];
}

/** Scrolls to a quoted sentence. False when it is not on the page. */
export type FocusAnchor = (anchor: CommentAnchor) => boolean;

interface BubbleLayerProps {
  pageUrl: string;
  on: boolean; // the settings, for this site
  quiet: boolean; // nobody speaks without being asked
  introduced: boolean; // the keeper has said what this is, on some page
  selectionOff: boolean; // nobody asks for a comment on selected text
  panel?: Box; // where it is, while it is open
  onOpenPanel: (anchor?: CommentAnchor) => void;
  focusRef: React.Ref<FocusAnchor>;
  postedRef: React.Ref<AddPosted>;
}

/**
 * What the extension shows on the page itself. Also the only writer of
 * highlights, so that a mark always belongs to something it knows.
 */
export default function BubbleLayer({
  pageUrl,
  on,
  quiet,
  introduced,
  selectionOff,
  panel,
  onOpenPanel,
  focusRef,
  postedRef,
}: BubbleLayerProps) {
  const { comments, config, addPosted } = usePageBubbles(pageUrl, on);
  const crowds = useCrowds(comments, config?.cornerCount ?? 0);
  // What the reader is writing about, without the panel.
  const [draft, setDraft] = useState<(SelectedQuote & { on: string }) | null>(
    null
  );
  if (draft && !on) setDraft(null);
  // The page can tell when there is a stage. So one comes not with the first
  // comment that its visitor writes, but with the form for it, and then it stays.
  const [openedOn, setOpenedOn] = useState("");
  if ((panel || draft?.on === pageUrl) && openedOn !== pageUrl) {
    setOpenedOn(pageUrl);
  }
  const Stage = useLazy(
    loadStage,
    on && (comments.length > 0 || openedOn === pageUrl)
  );
  const [quote, forgetQuote] = useSelectedQuote(
    // What is copied into a draft is no quote. The panel has a form of its own.
    config?.selectionEnabled && !selectionOff && (!draft || panel)
      ? config.quoteMaxLength
      : 0
  );
  const SelectionButton = useLazy(loadSelectionButton, quote !== null);
  // Early, so that the one who asks is not gone for a moment.
  const Composer = useLazy(loadComposer, quote !== null || draft !== null);
  // Stays for a moment when everything else here has gone.
  const [farewell, setFarewell] = useState<ReactNode>(null);
  useEffect(() => {
    if (on) setFarewell(null); // undone, there or in the panel's menu
  }, [on]);

  useImperativeHandle(focusRef, () => focusAnchor, []);
  useImperativeHandle(postedRef, () => addPosted, [addPosted]);

  return (
    <>
      {Stage && config && crowds && (
        <Stage
          key={pageUrl}
          crowds={crowds}
          commentCount={comments.filter(({ isPosted }) => !isPosted).length}
          openCount={config.openCount}
          quiet={quiet}
          introduced={introduced}
          panel={panel}
          onOpenPanel={onOpenPanel}
          onFarewell={setFarewell}
        />
      )}
      {SelectionButton && quote && (
        <SelectionButton
          end={quote.end}
          onClick={() => {
            forgetQuote();
            // An open panel has a form already, and maybe a draft in it.
            if (panel) onOpenPanel(quote.anchor);
            else setDraft({ ...quote, on: pageUrl });
          }}
        />
      )}
      {Composer && draft && (
        <Composer
          // Not the page's address now: some sites change that while the reader
          // scrolls, and the draft must not be lost, nor end up elsewhere.
          pageUrl={draft.on}
          anchor={draft.anchor}
          end={draft.end}
          panel={panel}
          onClose={() => setDraft(null)}
        />
      )}
      {farewell}
    </>
  );
}

/** Loads a component when it is needed for the first time. Null until then. */
function useLazy<Props>(
  load: () => Promise<{ default: ComponentType<Props> }>,
  isNeeded: boolean
): ComponentType<Props> | null {
  const [Loaded, setLoaded] = useState<ComponentType<Props> | null>(null);
  useEffect(() => {
    if (!isNeeded) return;
    load().then(
      (module) => setLoaded(() => module.default),
      // The extension was updated under an open page, and the file is gone.
      (e) => {
        if (__DEV__) console.log("[bubbles] not loaded", e);
      }
    );
  }, [load, isNeeded]);
  return isNeeded ? Loaded : null;
}

const NOBODY: Crowd[] = [];

/**
 * Finds the quoted sentences and marks them, again whenever the page changes.
 * Null before the first time, if there is anything to find.
 */
function useCrowds(
  comments: PageComment[],
  cornerCount: number
): Crowd[] | null {
  const [crowds, setCrowds] = useState<Crowd[] | null>(null);
  const latest = useRef({ comments, cornerCount });
  const pendingPass = useRef<number>();
  const lastPassMs = useRef(0);

  // The first request sets the time and later ones don't move it. A page that
  // never stops changing would otherwise put the pass off for good.
  const requestPass = useCallback(() => {
    pendingPass.current ??= window.setTimeout(() => {
      pendingPass.current = undefined;
      const startedAt = performance.now();
      const { comments, cornerCount } = latest.current;
      const crowds = findCrowds(comments, cornerCount);
      markSentences(crowds);
      // With all that the director does about it.
      flushSync(() => setCrowds(crowds));
      lastPassMs.current = performance.now() - startedAt;
    }, Math.max(PASS_DELAY_MS, PASS_REST_FACTOR * lastPassMs.current));
  }, []);

  const theirs = comments.filter(({ isPosted }) => !isPosted).length;
  useEffect(() => {
    latest.current = { comments, cornerCount };
    if (theirs === comments.length) {
      if (theirs > 0) requestPass();
      return;
    }
    // The reader has posted something. No pass for that: the page can see the
    // marks and the creatures of the others, and must not find any change.
    if (pendingPass.current) return;
    const posted = findCrowds(comments.slice(theirs), 0);
    setCrowds((all) => [...(all ?? []).filter((c) => !isNew(c)), ...posted]);
  }, [comments, theirs, cornerCount, requestPass]);

  // Most pages have no comments. They are not watched and never scanned.
  const hasComments = comments.length > 0;
  useEffect(() => {
    if (!hasComments) return;
    const observer = new MutationObserver((records) => {
      if (!records.every(isOwnChange)) requestPass();
    });
    // Not <body>, which some sites replace (see ../panel/index.tsx).
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    window.addEventListener("resize", requestPass);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", requestPass);
      window.clearTimeout(pendingPass.current);
      pendingPass.current = undefined;
      markSentences([]);
      setCrowds(null);
    };
  }, [hasComments, requestPass]);

  // Every page begins without any, so these are never those of the one before.
  return hasComments && (crowds || theirs > 0) ? crowds : NOBODY;
}

function markSentences(crowds: Crowd[]): void {
  const ranges = crowds
    .filter((crowd) => !isNew(crowd)) // see setHighlight
    .flatMap(({ range }) => range ?? []);
  const dark = new Set(
    ranges.filter((range) => isOnDark(range.startContainer.parentElement!))
  );
  setHighlight("commentarium-quote-dark", [...dark]);
  setHighlight(
    "commentarium-quote",
    ranges.filter((range) => !dark.has(range))
  );
}

function isOwnChange({ target }: MutationRecord): boolean {
  const element = target instanceof Element ? target : target.parentElement;
  return !!element?.closest(OWN_ROOTS);
}

let flash: number | undefined;

const focusAnchor: FocusAnchor = (anchor) => {
  const range = resolveAnchor(anchor, buildTextIndex());
  if (!range) return false;

  scrollToMiddle(range);

  window.clearTimeout(flash);
  setHighlight("commentarium-quote-focus", [range]);
  flash = window.setTimeout(
    () => setHighlight("commentarium-quote-focus", []),
    FLASH_MS
  );
  return true;
};

/**
 * Only elements can be scrolled to, and the sentence may be far from the middle
 * of a long one. So after that it is centered in each scroller around it, from
 * the inside out. Instant, or a step would measure before the last has moved.
 */
function scrollToMiddle(range: Range): void {
  const behavior = "instant";
  const parent = range.startContainer.parentElement;
  parent?.scrollIntoView({ behavior, block: "center" });

  const center = (scroller: Element | Window, middle: number) => {
    const { top, height } = range.getBoundingClientRect();
    scroller.scrollBy({ behavior, top: top + height / 2 - middle });
  };
  // Does nothing to the elements that don't scroll. The scrolling element
  // stands for the window, whose middle is not that element's.
  for (
    let element = parent;
    element && element !== document.scrollingElement;
    element = element.parentElement
  ) {
    const { top, height } = element.getBoundingClientRect();
    center(element, top + height / 2);
  }
  center(window, window.innerHeight / 2);
}
