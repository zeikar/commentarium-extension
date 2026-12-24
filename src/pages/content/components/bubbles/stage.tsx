import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CommentAnchor } from "@pages/background/bubbles/api";
import type { Slot } from "./crew";
import CrowdView from "./crowd";
import { Director } from "./director";
import { letDragsThrough } from "./drag";
import { followPointer } from "./gaze";
import type { Crowd } from "./groups";
import Keeper from "./keeper";
import { shadowRoot, undoZoom } from "./shadowHost";
import { heard, type Spot } from "./spots";
import { useVoice } from "./voice";

export interface StageProps {
  crowds: Crowd[]; // a new list after every pass over the page
  commentCount: number; // of other people, also those that have no creature
  openCount: number; // crowds that begin to speak without being asked
  quiet: boolean;
  introduced: boolean;
  onOpenPanel: (anchor?: CommentAnchor) => void;
  onFarewell: (farewell: ReactNode) => void; // what to show without this
}

/**
 * The creatures on the page. In a chunk of its own, which is loaded only where
 * there is something to show. Who is awake is known only here, so it holds for
 * one page view.
 */
export default function Stage({
  crowds,
  commentCount,
  openCount,
  quiet,
  introduced,
  onOpenPanel,
  onFarewell,
}: StageProps) {
  const [{ spots, keeper }, setDrawn] = useState<Drawn>({ spots: [] });
  const director = useRef<Director>();
  const hasVoice = useVoice();

  useEffect(() => {
    // Its bubbles are measured in this font.
    if (!hasVoice) return;
    director.current = new Director(shadowRoot, (spots, keeper) =>
      setDrawn({ spots, keeper })
    );
    return () => {
      director.current?.dispose();
      director.current = undefined;
    };
  }, [hasVoice]);

  useEffect(() => {
    if (!director.current) return;
    undoZoom();
    const { speech } = director.current;
    speech.quiet = quiet;
    speech.setOpeners(crowds.slice(0, openCount).map(({ id }) => id));
    // With one the page would know that its visitor wrote the only comment.
    director.current.hasKeeper = commentCount > 0;
    director.current.update(crowds);
  }, [hasVoice, crowds, commentCount, openCount, quiet]);

  useEffect(() => followPointer(shadowRoot), []);
  useEffect(letDragsThrough, []);

  return (
    <>
      {spots.map((spot) =>
        createPortal(
          <CrowdView
            spot={spot}
            director={director.current!}
            onOpenPanel={onOpenPanel}
          />,
          spot.frame.content,
          spot.crowd.id
        )
      )}
      {keeper && (
        <Keeper
          slot={keeper}
          commentCount={commentCount}
          introduced={introduced}
          director={director.current!}
          onOpenPanel={onOpenPanel}
          onFarewell={onFarewell}
        />
      )}
      {createPortal(
        <div className="aloud" aria-live="polite">
          {wordsAskedFor(spots)}
        </div>,
        shadowRoot
      )}
    </>
  );
}

interface Drawn {
  spots: Spot[];
  keeper?: Slot;
}

/**
 * What the reader just asked for, again for a screen reader, which does not
 * notice a bubble that opens somewhere else. A list can be read by itself.
 */
function wordsAskedFor(spots: Spot[]): string {
  const [latest] = spots
    .filter(({ say }) => say?.isAsked)
    .sort((a, b) => b.say!.turn - a.say!.turn);
  const comment = latest?.say?.who !== "all" && latest && heard(latest);
  // Of the reader's own nothing is where the page could find it (inert.ts).
  return comment && !comment.isPosted ? comment.text : "";
}
