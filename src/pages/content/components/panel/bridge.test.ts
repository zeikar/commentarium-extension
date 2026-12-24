import { beforeEach, describe, expect, it, vi } from "vitest";
import { isTrustedEvent } from "../bubbles/trusted";
import { postToFrame, readFrameMessage } from "./bridge";

// The real guard unless a test replaces it: a test's events are never trusted.
vi.mock("../bubbles/trusted", { spy: true });

const WEB_APP = "https://commentarium.app";
const iframeWindow = document.body.appendChild(document.createElement("iframe"))
  .contentWindow!;

const anchor = {
  exact: "the quoted sentence",
  prefix: "right before ",
  suffix: " right after",
  path: "body>p:1",
};
const ready = { type: "commentarium.frame.ready" };
const focusAnchor = { type: "commentarium.frame.focusAnchor", anchor };

const read = (data: unknown, from: MessageEventInit = {}) =>
  readFrameMessage(
    new MessageEvent("message", {
      data,
      origin: WEB_APP,
      source: iframeWindow,
      ...from,
    }),
    iframeWindow
  );

describe("readFrameMessage", () => {
  beforeEach(() => {
    vi.mocked(isTrustedEvent).mockReturnValue(true);
  });

  it("accepts both messages from the web app in the iframe", () => {
    expect(read(ready)).toEqual(ready);
    expect(read(focusAnchor)).toEqual(focusAnchor);
  });

  it.each([
    "https://evil.example",
    "http://commentarium.app",
    "https://www.commentarium.app",
    "https://commentarium.app.evil.example",
    location.origin,
    "",
  ])("rejects the origin %j", (origin) => {
    expect(read(ready, { origin })).toBeNull();
    expect(read(focusAnchor, { origin })).toBeNull();
  });

  it("rejects another window showing the web app", () => {
    for (const source of [window, null]) {
      expect(read(ready, { source })).toBeNull();
      expect(read(focusAnchor, { source })).toBeNull();
    }
  });

  it("rejects an event that a script made with the right origin and source", () => {
    vi.mocked(isTrustedEvent).mockReset(); // back to the real one
    expect(read(ready)).toBeNull();
    expect(read(focusAnchor)).toBeNull();
  });

  it("rejects a quote that could not have been posted", () => {
    for (const bad of [
      { ...anchor, exact: "" },
      { ...anchor, exact: "a".repeat(301) },
      { ...anchor, path: undefined },
      "a string",
      null,
      undefined,
    ]) {
      expect(read({ ...focusAnchor, anchor: bad })).toBeNull();
    }
  });

  it.each([[null], [undefined], ["text"], [{}], [{ type: "other", anchor }]])(
    "ignores unrelated data (%j)",
    (data) => {
      expect(read(data)).toBeNull();
    }
  );
});

describe("postToFrame", () => {
  it("addresses the web app only, whatever the iframe shows by then", () => {
    const postMessage = vi
      .spyOn(iframeWindow, "postMessage")
      .mockImplementation(() => {});
    const compose = { type: "commentarium.host.compose", anchor } as const;
    postToFrame(iframeWindow, compose);
    expect(postMessage.mock.calls).toEqual([[compose, WEB_APP]]);
  });
});
