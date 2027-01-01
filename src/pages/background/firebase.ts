import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth/web-extension";

const REQUIRED = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_APP_ID",
] as const;

function readConfig() {
  const env = import.meta.env;
  const missing = REQUIRED.filter((k) => !env[k]);
  if (missing.length > 0) {
    throw new Error(
      `firebase.ts: missing required env keys: ${missing.join(", ")}. ` +
        `Set them in .env.local (see .env.example).`
    );
  }
  return {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  };
}

const app = initializeApp(readConfig());
export let auth: ReturnType<typeof getAuth>;

/**
 * Not when the worker starts, which every page view makes it do: Firebase
 * checks a stored sign-in at once, and that sends the user's ID token to Google.
 */
export function startAuth(): void {
  if (auth) return;
  const opened = getAuth(app);
  const emulator = import.meta.env.VITE_AUTH_EMULATOR_URL; // dev builds only
  // Throws on a bad URL. Then there must be no auth, or the next message would
  // use the real project.
  if (emulator)
    connectAuthEmulator(opened, emulator, { disableWarnings: true });
  auth = opened;
}
