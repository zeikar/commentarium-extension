import { expect, it, vi } from "vitest";
import {
  dispatchChromeMessage,
  dispatchExternalMessage,
} from "../../../test-utils/vitest.setup";
import { connectAuthEmulator, getAuth } from "firebase/auth/web-extension";

vi.mock("firebase/app", () => ({ initializeApp: vi.fn() }));
vi.mock("firebase/auth/web-extension", () => ({
  getAuth: vi.fn(() => ({
    currentUser: null,
    authStateReady: async () => {},
  })),
  connectAuthEmulator: vi.fn(),
}));

it("checks the account only when the web app asks for it, not on a page view", async () => {
  for (const key of ["API_KEY", "AUTH_DOMAIN", "PROJECT_ID", "APP_ID"]) {
    vi.stubEnv(`VITE_FIREBASE_${key}`, "stub");
  }
  await import("./auth");
  await import("./bubbles");
  dispatchChromeMessage(
    { type: "commentarium.bubbles.get", url: "https://example.com/" },
    { id: chrome.runtime.id }
  );
  await dispatchExternalMessage({ type: "commentarium.bubbles.posted" });
  // Firebase sends the user's ID token to Google when it is created.
  expect(getAuth).not.toHaveBeenCalled();

  const refresh = { type: "commentarium.auth.refreshSession" };
  await dispatchExternalMessage(refresh);
  await dispatchExternalMessage(refresh);
  expect(getAuth).toHaveBeenCalledOnce();
});

it("never falls back to the real project when the emulator's URL is bad", async () => {
  vi.stubEnv("VITE_AUTH_EMULATOR_URL", "localhost:9099");
  vi.mocked(connectAuthEmulator).mockImplementation(() => {
    throw new Error("auth/invalid-emulator-scheme");
  });
  vi.resetModules(); // one without an account yet
  const firebase = await import("./firebase");
  expect(firebase.startAuth).toThrow();
  expect(firebase.startAuth).toThrow(); // the next message
  expect(firebase.auth).toBeUndefined();
});
