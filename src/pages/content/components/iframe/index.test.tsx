import { describe, it, expect } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import IFrame from "./index";

describe("IFrame", () => {
  it("renders the commentarium URL with surface=extension and anchors=1 appended", () => {
    const { container } = render(<IFrame url="https://example.com/page?v=1" />);
    const iframe = container.querySelector("iframe");
    expect(iframe).not.toBeNull();
    const src = iframe!.getAttribute("src");
    expect(src).toBe(
      "https://commentarium.app/comments?url=" +
        encodeURIComponent("https://example.com/page?v=1") +
        "&surface=extension&anchors=1",
    );
  });

  it("renders an empty-state placeholder when url is empty", () => {
    const { container } = render(<IFrame url="" />);
    expect(container.textContent).toContain("No URL");
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("sends only the part of the URL that identifies the page", () => {
    const { container } = render(
      <IFrame url="https://user:pass@example.com/page?token=s3cret&v=1#frag" />,
    );
    const iframe = container.querySelector("iframe")!;
    expect(new URL(iframe.src).searchParams.get("url")).toBe(
      "https://example.com/page?v=1",
    );
    // A host page with a lax Referrer-Policy would otherwise leak the full URL.
    expect(iframe.getAttribute("referrerpolicy")).toBe("strict-origin");
  });

  it("keeps the loaded iframe when only dropped parts of the URL change", () => {
    const { container, rerender } = render(
      <IFrame url="https://example.com/page?v=1" />,
    );
    const iframe = container.querySelector("iframe")!;
    fireEvent.load(iframe);
    expect(iframe).not.toHaveClass("hidden");

    rerender(<IFrame url="https://example.com/page?v=1&utm_source=x#comments" />);
    expect(container.querySelector("iframe")).toBe(iframe);
    // onLoad will not fire again, so a re-shown spinner would never go away.
    expect(iframe).not.toHaveClass("hidden");
  });

  it("reloads the iframe when the page changes", () => {
    const { container, rerender } = render(
      <IFrame url="https://example.com/page?v=1" />,
    );
    const iframe = container.querySelector("iframe")!;
    fireEvent.load(iframe);

    rerender(<IFrame url="https://example.com/page?v=2" />);
    expect(container.querySelector("iframe")).not.toBe(iframe);
    expect(container.querySelector("iframe")).toHaveClass("hidden");
  });
});
