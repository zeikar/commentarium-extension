import { describe, expect, it } from "vitest";
import { buildManifest } from "./manifest";

const baseEnv = {
  VITE_GOOGLE_OAUTH_WEB_CLIENT_ID: "test-client.apps.googleusercontent.com",
};

describe("buildManifest — CHIPS contract", () => {
  it("does NOT ship a hardcoded `key` field when VITE_EXTENSION_KEY is unset", () => {
    const m = buildManifest(baseEnv);
    expect((m as { key?: string }).key).toBeUndefined();
  });

  it("includes `key` from VITE_EXTENSION_KEY when the env var is set (unpacked-dev parity)", () => {
    const m = buildManifest({ ...baseEnv, VITE_EXTENSION_KEY: "DEV_KEY_VALUE" });
    expect((m as { key?: string }).key).toBe("DEV_KEY_VALUE");
  });

  it("does not include host_permissions", () => {
    const m = buildManifest(baseEnv);
    expect((m as { host_permissions?: unknown }).host_permissions).toBeUndefined();
  });

  it("does not include the `cookies` permission", () => {
    const m = buildManifest(baseEnv);
    expect(m.permissions).not.toContain("cookies");
  });

  it("permissions are exactly activeTab + identity + storage", () => {
    const m = buildManifest(baseEnv);
    expect(m.permissions?.sort()).toEqual(["activeTab", "identity", "storage"].sort());
  });

  it("minimum_chrome_version is 114 (CHIPS floor)", () => {
    const m = buildManifest(baseEnv);
    expect(m.minimum_chrome_version).toBe("114");
  });

  it("externally_connectable still pins to commentarium.app/*", () => {
    const m = buildManifest(baseEnv);
    expect(m.externally_connectable?.matches).toEqual(["https://commentarium.app/*"]);
  });

  it("lets a dev build talk to another web app, and only to that", () => {
    const env = { ...baseEnv, VITE_WEB_ORIGIN: "http://localhost:3000" };
    expect(buildManifest(env).externally_connectable?.matches).toEqual([
      "http://localhost:3000/*",
    ]);
  });

  it("rejects a VITE_WEB_ORIGIN that is more than an origin", () => {
    const env = { ...baseEnv, VITE_WEB_ORIGIN: "http://localhost:3000/" };
    expect(() => buildManifest(env)).toThrow(/VITE_WEB_ORIGIN/);
  });

  it("appends a `(DEV)` suffix to `name` only when isDev is true", () => {
    const prod = buildManifest(baseEnv);
    const dev = buildManifest(baseEnv, { isDev: true });
    expect(prod.name).not.toMatch(/\(DEV\)$/);
    expect(dev.name).toBe(`${prod.name} (DEV)`);
  });
});

describe("buildManifest — store listing", () => {
  it("uses the display name, not the npm package name", () => {
    const m = buildManifest(baseEnv);
    expect(m.name).toBe("Commentarium: Comments & Ratings for Any Website");
    expect(m.short_name).toBe("Commentarium");
  });

  // https://developer.chrome.com/docs/extensions/reference/manifest
  it("stays within Chrome's length limits", () => {
    const m = buildManifest(baseEnv, { isDev: true });
    expect(m.name.length).toBeLessThanOrEqual(75);
    expect(m.short_name!.length).toBeLessThanOrEqual(12);
    expect(m.description!.length).toBeLessThanOrEqual(132);
  });
});
