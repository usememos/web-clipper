import { beforeEach, describe, expect, it } from "vitest";
import { browserMock } from "@/test/browser-mock";
import {
  CLIP_RECORDS_KEY,
  CLIP_RECORDS_MAX_BYTES,
  type ClipConnection,
  type ClipRecord,
  clearClipRecords,
  findLatestClipStatus,
  fitClipRecords,
  listClipRecords,
  normalizeClipSourceUrl,
  recordSuccessfulClip,
} from "../clip-records";

const connection: ClipConnection = {
  source: "direct",
  connectionId: "direct_123",
  credentials: {
    instanceUrl: "https://memos.example.com/",
    accessToken: "secret",
  },
  user: {
    name: "users/steven",
    displayName: "Steven",
  },
};

const storedRecord = (id: string, savedAt: number, text: string): ClipRecord => ({
  schemaVersion: 1,
  id,
  dedupeKey: `v1:${id.padEnd(64, "0")}`,
  instanceUrl: "https://memos.example.com",
  sourceUrl: `https://example.com/${id}`,
  sourceTitle: `Title of ${id}`,
  selection: { markdown: text, imageCount: 2 },
  memoContent: `> ${text}`,
  visibility: "PRIVATE",
  memoName: `memos/${id}`,
  memoUrl: `https://memos.example.com/m/${id}`,
  savedAt,
});
const jsonBytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

describe("clip record storage budget", () => {
  const records = {
    oldest: storedRecord("oldest", 100, "a".repeat(2_000)),
    middle: storedRecord("middle", 200, "b".repeat(2_000)),
    newest: storedRecord("newest", 300, "c".repeat(2_000)),
  };

  it("leaves a history that fits untouched", () => {
    expect(fitClipRecords(records, 1_000_000)).toBe(records);
  });

  it("drops the text of the oldest clips first and keeps what identifies them", () => {
    // Three clips of about 4.4 kB each; dropping one clip's text is enough to fit.
    const fitted = fitClipRecords(records, 10_000);

    expect(jsonBytes(fitted)).toBeLessThanOrEqual(10_000);
    expect(fitted.oldest).toEqual({
      ...records.oldest,
      memoContent: "",
      selection: { markdown: "", imageCount: 2 },
      textTrimmed: true,
    });
    expect(fitted.middle).toBe(records.middle);
    expect(fitted.newest).toBe(records.newest);
  });

  it("measures multi-byte text by its stored size, not its character count", () => {
    const wide = { only: storedRecord("only", 100, "字".repeat(1_000)) };
    expect(fitClipRecords(wide, 5_000).only?.textTrimmed).toBe(true);
  });

  it("removes whole clips, oldest first, only when the details alone no longer fit", () => {
    const fitted = fitClipRecords(records, 700);

    expect(Object.keys(fitted)).toEqual(["newest"]);
    expect(fitted.newest?.textTrimmed).toBe(true);
    expect(fitted.newest?.memoUrl).toBe("https://memos.example.com/m/newest");
  });
});

describe("clip records", () => {
  beforeEach(async () => {
    await browserMock.storage.local.clear();
  });

  it("normalizes only known tracking noise while preserving page semantics", () => {
    expect(normalizeClipSourceUrl("https://example.com/post?id=7&utm_source=email#comments")).toBe("https://example.com/post?id=7");
    expect(normalizeClipSourceUrl("https://example.com/app#/notes/42")).toBe("https://example.com/app#/notes/42");
    expect(normalizeClipSourceUrl("https://example.com/search?q=web+clipper")).toBe("https://example.com/search?q=web+clipper");
  });

  it("keeps every save and returns the newest matching record", async () => {
    const capture = {
      sourceUrl: "https://example.com/post?utm_campaign=newsletter",
      sourceTitle: "A useful post",
      selectionMarkdown: "A selected paragraph",
      imageCount: 1,
    };
    await recordSuccessfulClip({
      connection,
      capture,
      recordId: "clip_first",
      memoContent: "First memo",
      visibility: "PRIVATE",
      memoUrl: "https://memos.example.com/m/first",
      savedAt: 100,
    });
    await recordSuccessfulClip({
      connection,
      capture: { ...capture, sourceUrl: "https://example.com/post#section" },
      recordId: "clip_second",
      memoContent: "Second memo",
      visibility: "PROTECTED",
      memoUrl: "https://memos.example.com/m/second",
      savedAt: 200,
    });

    const records = await listClipRecords();
    expect(records).toHaveLength(2);
    expect(records.map((record) => record.id)).toEqual(["clip_second", "clip_first"]);
    expect(records[0]).toMatchObject({
      selection: { markdown: "A selected paragraph", imageCount: 1 },
      memoContent: "Second memo",
      memoName: "memos/clip_second",
      visibility: "PROTECTED",
    });
    expect(await findLatestClipStatus(connection, "https://example.com/post?utm_medium=social")).toEqual({
      memoUrl: "https://memos.example.com/m/second",
      savedAt: 200,
    });
    expect(await findLatestClipStatus({ ...connection, connectionId: "reconnected" }, "https://example.com/post")).not.toBeNull();
  });

  it("clears the whole history and the popup's saved hint with it", async () => {
    await recordSuccessfulClip({
      connection,
      capture: { sourceUrl: "https://example.com/post", sourceTitle: "Post", imageCount: 0 },
      recordId: "clip_only",
      memoContent: "Memo",
      visibility: "PRIVATE",
      memoUrl: "https://memos.example.com/m/only",
    });

    await clearClipRecords();

    expect(await listClipRecords()).toEqual([]);
    expect(await findLatestClipStatus(connection, "https://example.com/post")).toBeNull();
  });

  it("keeps the history within its storage budget as new clips are saved", async () => {
    const large = "x".repeat(CLIP_RECORDS_MAX_BYTES / 4);
    await browserMock.storage.local.set({
      [CLIP_RECORDS_KEY]: { old_a: storedRecord("old_a", 100, large), old_b: storedRecord("old_b", 200, large) },
    });

    await recordSuccessfulClip({
      connection,
      capture: { sourceUrl: "https://example.com/new", sourceTitle: "New", imageCount: 0 },
      recordId: "clip_new",
      memoContent: "New memo",
      visibility: "PRIVATE",
      memoUrl: "https://memos.example.com/m/new",
      savedAt: 300,
    });

    const stored = (await browserMock.storage.local.get(CLIP_RECORDS_KEY))[CLIP_RECORDS_KEY];
    expect(jsonBytes(stored)).toBeLessThanOrEqual(CLIP_RECORDS_MAX_BYTES);
    const history = await listClipRecords();
    expect(history.map((record) => [record.id, record.textTrimmed ?? false])).toEqual([
      ["clip_new", false],
      ["old_b", false],
      ["old_a", true],
    ]);
    // The popup's "already saved" hint only needs the details that survive trimming.
    expect(history[2]).toMatchObject({ sourceTitle: "Title of old_a", memoUrl: "https://memos.example.com/m/old_a" });
  });
});
