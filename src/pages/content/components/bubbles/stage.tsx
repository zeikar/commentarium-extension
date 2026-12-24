import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CommentAnchor } from "@pages/background/bubbles/api";
import type { Slot } from "./crew";
import CrowdView from "./crowd";
import { COLORS, type ColorName, creatureFor } from "./creatureShapes";
import { Director } from "./director";
import { followPointer } from "./gaze";
import type { Crowd } from "./groups";
import { setHighlight } from "./highlights";
import Keeper from "./keeper";
import { shadowRoot } from "./shadowHost";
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
    const { speech } = director.current;
    speech.quiet = quiet;
    speech.setOpeners(crowds.slice(0, openCount).map(({ id }) => id));
    director.current.update(crowds);
  }, [hasVoice, crowds, openCount, quiet]);

  useSpokenMarks(spots);
  useEffect(() => followPointer(shadowRoot), []);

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
    </>
  );
}

interface Drawn {
  spots: Spot[];
  keeper?: Slot;
}

const colorNames = Object.keys(COLORS) as ColorName[];

/** The marks that depend on the creatures. The others are layer.tsx's. */
function useSpokenMarks(spots: Spot[]) {
  useEffect(() => {
    const restOf = (isDark: boolean) =>
      spots.flatMap(({ rest, isDark: dark }) =>
        rest && dark === isDark ? [rest] : []
      );
    setHighlight("commentarium-trail", restOf(false));
    setHighlight("commentarium-trail-dark", restOf(true));
    for (const color of colorNames) {
      const said = spots.filter((spot) => {
        const comment = heard(spot);
        // In crowd.tsx for one that the page must not know of.
        if (!comment || comment.isPosted) return false;
        return creatureFor(comment.id).color === color;
      });
      setHighlight(
        `commentarium-says-${color}`,
        said.flatMap(({ crowd }) => crowd.range ?? [])
      );
    }
  }, [spots]);

  useEffect(
    () => () => {
      setHighlight("commentarium-trail", []);
      setHighlight("commentarium-trail-dark", []);
      for (const color of colorNames) {
        setHighlight(`commentarium-says-${color}`, []);
      }
    },
    []
  );
}
