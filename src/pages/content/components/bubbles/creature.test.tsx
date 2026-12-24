import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import Creature from "./creature";
import { COLORS, creatureFor, type Pose, SHAPES } from "./creatureShapes";

const IDS = Array.from({ length: 300 }, (_, i) => `comment-${i}`);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("creatureFor", () => {
  it("gives a comment the same creature for everyone", () => {
    // A change of these changes who speaks the comments that are there.
    expect(creatureFor("eyf296p2")).toEqual({ shape: "horn", color: "leaf" });
    expect(creatureFor("8xtacvtq")).toEqual({
      shape: "hairy",
      color: "marigold",
    });
  });

  it("uses every shape and every color", () => {
    const creatures = IDS.map(creatureFor);
    expect(new Set(creatures.map(({ shape }) => shape))).toEqual(
      new Set(Object.keys(SHAPES))
    );
    expect(new Set(creatures.map(({ color }) => color))).toEqual(
      new Set(Object.keys(COLORS))
    );
  });
});

const creature = (props: Partial<Parameters<typeof Creature>[0]> = {}) => (
  <Creature
    commentId="8xtacvtq"
    label="Comment 1 of 2"
    pose="stand"
    state="asleep"
    scale={1.4}
    left={0}
    top={0}
    onClick={() => {}}
    {...props}
  />
);

describe("Creature", () => {
  it("is a button with a name that says whether it speaks", () => {
    const onClick = vi.fn();
    const { rerender } = render(creature({ onClick }));
    const button = screen.getByRole("button", {
      name: "Comment 1 of 2",
      expanded: false,
    });
    button.focus();
    expect(button).toHaveFocus();
    button.click();
    expect(onClick).toHaveBeenCalledOnce();

    rerender(creature({ state: "speaking" }));
    expect(button).toHaveAttribute("aria-expanded", "true");
  });

  it("can be drawn in every shape and pose", () => {
    const poses: Pose[] = ["stand", "hang", "crowd", "peek", "lean"];
    const onePerShape = Object.keys(SHAPES).map(
      (shape) => IDS.find((id) => creatureFor(id).shape === shape)!
    );
    for (const commentId of onePerShape) {
      for (const pose of poses) {
        const { container, unmount } = render(creature({ commentId, pose }));
        expect(container.innerHTML).not.toMatch(/NaN|undefined/);
        const boots = container.querySelectorAll(".ink .leg");
        const { hips } = SHAPES[creatureFor(commentId).shape];
        expect(boots).toHaveLength(hips && pose !== "crowd" ? 2 : 0);
        expect(!!container.querySelector(".hands")).toBe(pose === "peek");
        unmount();
      }
    }
  });

  it.each([
    ["blinks and looks around", "no-preference", true],
    ["keeps still for who asked for less motion", "reduce", false],
  ])("%s", async (_, preference, moves) => {
    vi.useFakeTimers();
    vi.mocked(window.matchMedia).mockImplementation(
      (media) => ({ matches: media.includes(preference) } as MediaQueryList)
    );
    render(creature({ state: "listening" }));
    const button = screen.getByRole("button");
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      seen.add(button.className + button.getAttribute("style"));
      await act(() => vi.advanceTimersByTimeAsync(100));
    }
    expect(seen.size > 1).toBe(moves);
  });
});
