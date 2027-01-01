import { WEB_ORIGIN } from "@pages/webOrigin";

/**
 * The only requests this worker makes to the web app: two public GETs, sent
 * without cookies. The contract is docs/api.md ("Bubbles") in the web repo;
 * the types are copied from its src/common/types/api.d.ts.
 */
const API = `${WEB_ORIGIN}/api/bubbles`;
const TIMEOUT_MS = 10_000;

const MAX_COMMENTS = 100;
const MAX_TEXT_LENGTH = 280;
// Same limits as the web app's src/common/lib/validation/anchor.ts.
const MAX_QUOTE_LENGTH = 300;
const MAX_QUOTE_CONTEXT_LENGTH = 32;
const MAX_QUOTE_PATH_LENGTH = 512;

export interface BubblesConfig {
  enabled: boolean; // automatic display on pages
  selectionEnabled: boolean; // select-to-comment button
  openCount: number; // sentences whose bubble starts open
  cornerCount: number; // comments on the whole page that get a creature
  listRefreshMinutes: number;
  quoteMaxLength: number;
}

export interface CommentAnchor {
  exact: string; // the quoted text
  prefix: string; // visible text right before it, "" when left out
  suffix: string; // visible text right after it, "" when left out
  path: string; // DOM position hint
}

export interface BubbleComment {
  id: string;
  text: string; // plain text, may be cut
  anchor: CommentAnchor | null;
}

export interface PageListResponse {
  config: BubblesConfig;
  hashes: string[]; // pageHash of every page that has received a comment
}

export interface BubblesResponse {
  config: BubblesConfig;
  comments: BubbleComment[];
}

export async function fetchPageList(): Promise<PageListResponse> {
  const { config, hashes } = await getJson(`${API}/pages`);
  if (!Array.isArray(hashes) || !hashes.every((h) => typeof h === "string")) {
    throw new Error("bubbles: bad page list");
  }
  return { config: readConfig(config), hashes };
}

export async function fetchBubbles(pageUrl: string): Promise<BubblesResponse> {
  const { config, comments } = await getJson(
    `${API}?url=${encodeURIComponent(pageUrl)}`
  );
  if (!Array.isArray(comments) || comments.length > MAX_COMMENTS) {
    throw new Error("bubbles: bad comment list");
  }
  return { config: readConfig(config), comments: comments.map(readComment) };
}

async function getJson(url: string): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    credentials: "omit",
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // The web app's own 400 and 500 don't get here: they carry no CORS header,
  // so fetch rejects.
  if (!response.ok) throw new Error(`bubbles: HTTP ${response.status}`);
  return response.json();
}

function readConfig(value: unknown): BubblesConfig {
  const raw = value as Record<string, unknown>;
  return {
    enabled: readBoolean(raw.enabled),
    selectionEnabled: readBoolean(raw.selectionEnabled),
    openCount: readNumber(raw.openCount, 0, 5),
    cornerCount: readNumber(raw.cornerCount, 0, 10),
    listRefreshMinutes: readNumber(raw.listRefreshMinutes, 60, 1440),
    quoteMaxLength: readNumber(raw.quoteMaxLength, 0, MAX_QUOTE_LENGTH),
  };
}

function readBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error("bubbles: bad config");
  return value;
}

function readNumber(value: unknown, min: number, max: number): number {
  if (typeof value !== "number") throw new Error("bubbles: bad config");
  return Math.min(Math.max(value, min), max);
}

function readComment(value: unknown): BubbleComment {
  const { id, text, anchor } = value as Record<string, unknown>;
  if (typeof id !== "string" || !isText(text, MAX_TEXT_LENGTH)) {
    throw new Error("bubbles: bad comment");
  }
  return { id, text, anchor: anchor === null ? null : readAnchor(anchor) };
}

/** A copy with only the four known fields. Throws on a bad anchor. */
export function readAnchor(value: unknown): CommentAnchor {
  const { exact, prefix, suffix, path } = value as Record<string, unknown>;
  if (
    !isText(exact, MAX_QUOTE_LENGTH) ||
    exact.trim() === "" ||
    !isText(prefix, MAX_QUOTE_CONTEXT_LENGTH) ||
    !isText(suffix, MAX_QUOTE_CONTEXT_LENGTH) ||
    !isText(path, MAX_QUOTE_PATH_LENGTH)
  ) {
    throw new Error("bubbles: bad anchor");
  }
  return { exact, prefix, suffix, path };
}

function isText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length <= maxLength;
}
