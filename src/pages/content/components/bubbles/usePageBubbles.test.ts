import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { BubblesAnswer } from "@pages/background/bubbles";
import type { BubblesConfig } from "@pages/background/bubbles/api";
import { usePageBubbles } from "./usePageBubbles";

const PAGE = "https://example.com/article";
const OTHER_PAGE = "https://example.com/other";

const CONFIG: BubblesConfig = {
  enabled: true,
  selectionEnabled: true,
  openCount: 2,
  cornerCount: 5,
  listRefreshMinutes: 360,
  quoteMaxLength: 300,
};

const hit = (id: string): BubblesAnswer => ({
  status: "hit",
  config: CONFIG,
  comments: [{ id, text: `Comment ${id}`, anchor: null }],
});

const sendMessage = chrome.runtime.sendMessage as unknown as Mock<
  (msg: { type: string; url: string }) => Promise<BubblesAnswer>
>;

/** Holds every answer back until `answers[i](answer)`. */
function holdAnswers() {
  const answers: ((answer: BubblesAnswer) => void)[] = [];
  sendMessage.mockImplementation(
    () => new Promise((resolve) => answers.push(resolve))
  );
  return answers;
}

async function mountHook(pageUrl = PAGE, on = true) {
  const view = renderHook(
    (props: { pageUrl: string; on: boolean }) =>
      usePageBubbles(props.pageUrl, props.on),
    { initialProps: { pageUrl, on } }
  );
  await act(async () => {});
  const rerender = async (nextUrl: string, nextOn = true) => {
    view.rerender({ pageUrl: nextUrl, on: nextOn });
    await act(async () => {});
  };
  const shown = () => view.result.current.comments.map(({ id }) => id);
  const post = (id: string, pageUrl = PAGE) =>
    act(async () =>
      view.result.current.addPosted({
        type: "commentarium.bubbles.posted",
        pageUrl,
        comment: { id, text: "Mine", anchor: null },
      })
    );
  return { ...view, rerender, shown, post };
}

let hidden = false;
const setHidden = (value: boolean) =>
  act(async () => {
    hidden = value;
    document.dispatchEvent(new Event("visibilitychange"));
  });

beforeEach(() => {
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("when it asks", () => {
  it("asks once about the page and keeps the comments", async () => {
    sendMessage.mockResolvedValue(hit("a"));
    const { result, rerender, shown } = await mountHook();
    await rerender(PAGE);

    expect(sendMessage.mock.calls).toEqual([
      [{ type: "commentarium.bubbles.get", url: PAGE }],
    ]);
    expect(shown()).toEqual(["a"]);
    expect(result.current.config).toEqual(CONFIG);
  });

  it("never asks while switched off", async () => {
    const { rerender } = await mountHook(PAGE, false);
    await rerender(OTHER_PAGE, false);
    await setHidden(true);
    await setHidden(false);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("waits in a hidden tab until it is first visible", async () => {
    hidden = true;
    sendMessage.mockResolvedValue(hit("a"));
    const { shown } = await mountHook();
    // The page can fire this event itself.
    await setHidden(true);
    expect(sendMessage).not.toHaveBeenCalled();

    await setHidden(false);
    expect(shown()).toEqual(["a"]);

    await setHidden(true);
    await setHidden(false);
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it("asks only about the last page of a hidden tab", async () => {
    hidden = true;
    const { rerender } = await mountHook();
    await rerender(OTHER_PAGE);
    await setHidden(false);
    expect(sendMessage.mock.calls.map(([{ url }]) => url)).toEqual([
      OTHER_PAGE,
    ]);
  });

  it("never asks when switched off before the tab was visible", async () => {
    hidden = true;
    const { rerender } = await mountHook();
    await rerender(PAGE, false);
    await setHidden(false);
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe("what it shows", () => {
  it.each<BubblesAnswer>([
    { status: "miss", config: CONFIG },
    { status: "off", config: { ...CONFIG, enabled: false } },
    { status: "error", config: CONFIG },
    { status: "error" },
  ])("keeps only the config of $status", async (answer) => {
    sendMessage.mockResolvedValue(answer);
    const { result } = await mountHook();
    expect(result.current).toMatchObject({
      comments: [],
      config: answer.config,
    });
  });

  it.each([
    ["rejects", async () => Promise.reject(new Error("no receiver"))],
    ["answers nothing", async () => undefined as unknown as BubblesAnswer],
  ])("shows nothing when the worker %s", async (_, answer) => {
    sendMessage.mockImplementation(answer);
    const { result } = await mountHook();
    expect(result.current).toMatchObject({ comments: [] });
    expect(result.current.config).toBeUndefined();
  });

  it("ignores answers for the pages before", async () => {
    const answers = holdAnswers();
    const { rerender, shown } = await mountHook();
    await rerender(OTHER_PAGE);
    await rerender(PAGE);

    await act(async () => answers[0](hit("first")));
    expect(shown()).toEqual([]);
    await act(async () => answers[2](hit("current")));
    await act(async () => answers[1](hit("second")));
    expect(shown()).toEqual(["current"]);
  });

  it("drops the comments of the previous page at once", async () => {
    sendMessage.mockResolvedValueOnce(hit("a"));
    const { rerender, shown } = await mountHook();
    holdAnswers();
    await rerender(OTHER_PAGE);
    expect(shown()).toEqual([]);
  });

  it("drops the comments when switched off and asks again when on", async () => {
    sendMessage.mockResolvedValueOnce(hit("a"));
    const { rerender, shown } = await mountHook();
    const answers = holdAnswers();

    await rerender(PAGE, false);
    expect(shown()).toEqual([]);

    await rerender(PAGE, true);
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(shown()).toEqual([]);
    await act(async () => answers[0](hit("b")));
    expect(shown()).toEqual(["b"]);
  });

  it("ignores an answer that comes after a switch off", async () => {
    const answers = holdAnswers();
    const { rerender, shown } = await mountHook();
    await rerender(PAGE, false);
    await rerender(PAGE, true);
    await act(async () => answers[0](hit("late")));
    expect(shown()).toEqual([]);
  });
});

describe("a comment that the reader posted", () => {
  it("comes last and is told apart from the others", async () => {
    sendMessage.mockResolvedValue(hit("a"));
    const { result, post } = await mountHook();
    await post("mine");
    expect(
      result.current.comments.map(({ id, isPosted }) => [id, isPosted])
    ).toEqual([
      ["a", undefined],
      ["mine", true],
    ]);
  });

  it("is also added on a page that had none", async () => {
    sendMessage.mockResolvedValue({ status: "miss", config: CONFIG });
    const { shown, post } = await mountHook();
    await post("mine");
    expect(shown()).toEqual(["mine"]);
  });

  it("is there once, also when the list had it already", async () => {
    sendMessage.mockResolvedValue(hit("a"));
    const { shown, post } = await mountHook();
    await post("a");
    await post("mine");
    await post("mine");
    expect(shown()).toEqual(["a", "mine"]);
  });

  it("is ignored on another page, and while switched off", async () => {
    sendMessage.mockResolvedValue(hit("a"));
    const { rerender, shown, post } = await mountHook();
    await post("mine", OTHER_PAGE);
    expect(shown()).toEqual(["a"]);
    await rerender(PAGE, false);
    await post("mine");
    expect(shown()).toEqual([]);
  });

  it("is gone on the next page", async () => {
    sendMessage.mockResolvedValue(hit("a"));
    const { rerender, shown, post } = await mountHook();
    await post("mine");
    await rerender(OTHER_PAGE);
    expect(shown()).toEqual(["a"]);
  });
});
