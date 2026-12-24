import Chrome from "chrome";

declare namespace chrome {
  export default Chrome;
}

// Compile-time constant injected by vite (`define`). True for `npm run dev`,
// false for production builds. Use it to gate dev-only code paths so they
// tree-shake out of release bundles.
declare global {
  const __DEV__: boolean;

  interface Window {
    // The Navigation API, which this TypeScript doesn't know yet. Only the
    // part that panel/app.tsx uses.
    readonly navigation: EventTarget;
  }

  // Nor whether what is observed can really be seen (Intersection Observer v2).
  interface IntersectionObserverInit {
    trackVisibility?: boolean;
    delay?: number;
  }
  interface IntersectionObserverEntry {
    readonly isVisible: boolean;
  }

  // Nor does it know scroll-driven animations.
  class ScrollTimeline extends AnimationTimeline {
    constructor(options: { source: Element; axis: "x" | "y" });
  }
}

declare module "virtual:reload-on-update-in-background-script" {
  export const reloadOnUpdate: (watchPath: string) => void;
  export default reloadOnUpdate;
}

declare module "virtual:reload-on-update-in-view" {
  const refreshOnUpdate: (watchPath: string) => void;
  export default refreshOnUpdate;
}

declare module "*.svg" {
  import React = require("react");
  export const ReactComponent: React.SFC<React.SVGProps<SVGSVGElement>>;
  const src: string;
  export default src;
}

declare module "*.jpg" {
  const content: string;
  export default content;
}

declare module "*.png" {
  const content: string;
  export default content;
}

declare module "*.json" {
  const content: string;
  export default content;
}
