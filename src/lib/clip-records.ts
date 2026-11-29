import browser from "webextension-polyfill";
import type { VerifiedMemosUser } from "./connection-config";
import { isSpaceName, isVisibility, type MemosCredentials, normalizeInstanceUrl, type Visibility } from "./memos-client";

export const CLIP_RECORDS_KEY = "clipRecordsV1";

/**
 * Ceiling for the stored history. `storage.local` allows about 10 MB in total, shared with the
 * OAuth session, the connection, and the save journal, and a write past the quota fails for all
 * of them. Kept well under half so the history can never be what stops a sign-in or a save.
 */
export const CLIP_RECORDS_MAX_BYTES = 4 * 1024 * 1024;

export type ClipSelection = {
  markdown: string;
  imageCount: number;
};

export type ClipRecord = {
  schemaVersion: 1;
  id: string;
  dedupeKey: string;
  instanceUrl: string;
  sourceUrl: string;
  sourceTitle: string;
  selection?: ClipSelection;
  memoContent: string;
  /**
   * Set once this record's text was dropped to keep the history within its storage budget.
   * `memoContent` and the selection's markdown are then empty; the memo itself is untouched.
   */
  textTrimmed?: true;
  visibility: Visibility;
  space?: string;
  /** The Space's title at save time; the resource name stays the identity. */
  spaceTitle?: string;
  memoName: string;
  memoUrl: string;
  savedAt: number;
};

export type ClipSaveStatus = Pick<ClipRecord, "memoUrl" | "savedAt">;

export type ClipCaptureInput = {
  sourceUrl: string;
  sourceTitle: string;
  selectionMarkdown?: string;
  imageCount: number;
};

export type ClipConnection =
  | {
      source: "direct";
      connectionId: string;
      credentials: MemosCredentials;
      user: VerifiedMemosUser;
    }
  | {
      source: "usememos";
      connectionId: string;
      credentials: MemosCredentials;
    };

type ClipRecordStore = Record<string, ClipRecord>;

let storageMutation = Promise.resolve();

function queueStorageMutation<T>(operation: () => Promise<T>): Promise<T> {
  const result = storageMutation.then(operation, operation);
  storageMutation = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function isClipRecord(value: unknown): value is ClipRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (
    record.schemaVersion !== 1 ||
    typeof record.id !== "string" ||
    !record.id ||
    typeof record.dedupeKey !== "string" ||
    !record.dedupeKey.startsWith("v1:") ||
    typeof record.instanceUrl !== "string" ||
    typeof record.sourceUrl !== "string" ||
    typeof record.sourceTitle !== "string" ||
    typeof record.memoContent !== "string" ||
    (record.textTrimmed !== undefined && record.textTrimmed !== true) ||
    !isVisibility(record.visibility) ||
    (record.space !== undefined && !isSpaceName(record.space)) ||
    (record.spaceTitle !== undefined && typeof record.spaceTitle !== "string") ||
    typeof record.memoName !== "string" ||
    typeof record.memoUrl !== "string" ||
    typeof record.savedAt !== "number" ||
    !Number.isFinite(record.savedAt)
  ) {
    return false;
  }
  if (record.selection === undefined) return true;
  if (!record.selection || typeof record.selection !== "object") return false;
  const selection = record.selection as Record<string, unknown>;
  return (
    typeof selection.markdown === "string" &&
    typeof selection.imageCount === "number" &&
    Number.isInteger(selection.imageCount) &&
    selection.imageCount >= 0
  );
}

async function readClipRecordStore(): Promise<ClipRecordStore> {
  const stored = await browser.storage.local.get(CLIP_RECORDS_KEY);
  const raw = stored[CLIP_RECORDS_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).filter((entry): entry is [string, ClipRecord] => isClipRecord(entry[1])),
  );
}

const utf8 = new TextEncoder();

/** Approximates what one entry costs in storage: its key and value as UTF-8 JSON. */
function storedBytes(record: ClipRecord): number {
  return utf8.encode(JSON.stringify(record)).length + utf8.encode(JSON.stringify(record.id)).length + 2;
}

function withoutText(record: ClipRecord): ClipRecord {
  return {
    ...record,
    memoContent: "",
    ...(record.selection ? { selection: { markdown: "", imageCount: record.selection.imageCount } } : {}),
    textTrimmed: true,
  };
}

/**
 * Fits the history into `maxBytes`. The saved text is nearly all of a record's size, so the
 * oldest records give up their text first and keep everything that still identifies the clip:
 * title, source, destination, date, and the link to the memo. Whole records are removed, oldest
 * first, only if those details alone no longer fit.
 */
export function fitClipRecords(records: ClipRecordStore, maxBytes = CLIP_RECORDS_MAX_BYTES): ClipRecordStore {
  const sizes = new Map<string, number>();
  let total = 0;
  for (const record of Object.values(records)) {
    const size = storedBytes(record);
    sizes.set(record.id, size);
    total += size;
  }
  if (total <= maxBytes) return records;

  const fitted = { ...records };
  const oldestFirst = Object.values(records).sort((left, right) => left.savedAt - right.savedAt);
  for (const record of oldestFirst) {
    if (total <= maxBytes) return fitted;
    if (record.textTrimmed) continue;
    const trimmed = withoutText(record);
    const size = storedBytes(trimmed);
    total -= (sizes.get(record.id) ?? 0) - size;
    sizes.set(record.id, size);
    fitted[record.id] = trimmed;
  }
  for (const record of oldestFirst) {
    if (total <= maxBytes) break;
    total -= sizes.get(record.id) ?? 0;
    delete fitted[record.id];
  }
  return fitted;
}

/** User-visible history, newest first. Invalid/corrupt entries are ignored at the storage boundary. */
export async function listClipRecords(): Promise<ClipRecord[]> {
  return Object.values(await readClipRecordStore()).sort((left, right) => right.savedAt - left.savedAt);
}

/** Forgets the whole history. Queued behind any save still being recorded, so it cannot be undone by one. */
export async function clearClipRecords(): Promise<void> {
  await queueStorageMutation(() => browser.storage.local.remove(CLIP_RECORDS_KEY));
}

const TRACKING_PARAMETERS = new Set(["fbclid", "gclid", "dclid", "msclkid"]);

/** Conservative v1 URL identity: preserve page semantics and remove only known tracking noise. */
export function normalizeClipSourceUrl(sourceUrl: string): string {
  const trimmed = sourceUrl.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    if (!(url.hash.startsWith("#/") || url.hash.startsWith("#!"))) url.hash = "";
    for (const key of Array.from(url.searchParams.keys())) {
      if (key.toLowerCase().startsWith("utm_") || TRACKING_PARAMETERS.has(key.toLowerCase())) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return trimmed;
  }
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function clipDedupeKey(connection: ClipConnection, sourceUrl: string): Promise<string> {
  const accountId = connection.source === "direct" ? connection.user.name : connection.connectionId;
  const identity = [
    connection.source,
    accountId,
    normalizeInstanceUrl(connection.credentials.instanceUrl),
    normalizeClipSourceUrl(sourceUrl),
  ].join("\u0000");
  return `v1:${await sha256Hex(identity)}`;
}

export async function findLatestClipStatus(connection: ClipConnection, sourceUrl: string): Promise<ClipSaveStatus | null> {
  if (!sourceUrl.trim()) return null;
  const records = await listClipRecords();
  if (!records.length) return null;
  const dedupeKey = await clipDedupeKey(connection, sourceUrl);
  const record = records.find((candidate) => candidate.dedupeKey === dedupeKey);
  return record ? { memoUrl: record.memoUrl, savedAt: record.savedAt } : null;
}

export async function recordSuccessfulClip(input: {
  connection: ClipConnection;
  capture: ClipCaptureInput;
  recordId: string;
  memoContent: string;
  visibility: Visibility;
  memoUrl: string;
  space?: string;
  spaceTitle?: string;
  savedAt?: number;
}): Promise<void> {
  if (!input.capture.sourceUrl.trim()) return;
  const dedupeKey = await clipDedupeKey(input.connection, input.capture.sourceUrl);
  const selectionMarkdown = input.capture.selectionMarkdown?.trim() ?? "";
  const hasSelection = Boolean(selectionMarkdown || input.capture.imageCount);
  const record: ClipRecord = {
    schemaVersion: 1,
    id: input.recordId,
    dedupeKey,
    instanceUrl: normalizeInstanceUrl(input.connection.credentials.instanceUrl),
    sourceUrl: input.capture.sourceUrl,
    sourceTitle: input.capture.sourceTitle,
    ...(hasSelection ? { selection: { markdown: selectionMarkdown, imageCount: input.capture.imageCount } } : {}),
    memoContent: input.memoContent,
    visibility: input.visibility,
    ...(input.space ? { space: input.space } : {}),
    ...(input.space && input.spaceTitle ? { spaceTitle: input.spaceTitle } : {}),
    // Popup saves send recordId as the server's memoId, while memoUrl may use a
    // different public UID. Do not infer the API resource name from the web URL.
    memoName: `memos/${input.recordId}`,
    memoUrl: input.memoUrl,
    savedAt: input.savedAt ?? Date.now(),
  };

  await queueStorageMutation(async () => {
    const records = await readClipRecordStore();
    const previous = records[record.id];
    records[record.id] = previous ? { ...record, savedAt: previous.savedAt } : record;
    await browser.storage.local.set({ [CLIP_RECORDS_KEY]: fitClipRecords(records) });
  });
}
