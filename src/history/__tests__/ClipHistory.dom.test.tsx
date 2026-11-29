import { beforeEach, describe, expect, it } from "vitest";
import { ClipHistory } from "@/history/ClipHistory";
import type { ClipRecord } from "@/lib/clip-records";
import { browserMock } from "@/test/browser-mock";
import { renderWithUser, screen, within } from "@/test/render";

const records: ClipRecord[] = [
  {
    schemaVersion: 1,
    id: "clip_latest",
    dedupeKey: `v1:${"a".repeat(64)}`,
    instanceUrl: "https://memos.example.com",
    sourceUrl: "https://example.com/articles/web-clipping",
    sourceTitle: "A practical guide to web clipping",
    selection: { markdown: "Keep the thing the user deliberately selected.", imageCount: 2 },
    memoContent: "> Keep the thing the user deliberately selected.\n\n[A practical guide](https://example.com)",
    visibility: "PRIVATE",
    memoName: "memos/42",
    memoUrl: "https://memos.example.com/m/42",
    savedAt: 200,
  },
  {
    schemaVersion: 1,
    id: "clip_older",
    dedupeKey: `v1:${"b".repeat(64)}`,
    instanceUrl: "https://notes.example.net",
    sourceUrl: "https://another.example.org/reference",
    sourceTitle: "Reference notes",
    memoContent: "A plain page save",
    visibility: "PROTECTED",
    memoName: "memos/9",
    memoUrl: "https://notes.example.net/m/9",
    savedAt: 100,
  },
];

describe("ClipHistory", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/src/options/index.html?view=history");
    browserMock.runtime.sendMessage.mockResolvedValue(records);
  });

  it("shows saved clips in a searchable master-detail history", async () => {
    const { user } = renderWithUser(<ClipHistory />);

    expect(await screen.findByRole("heading", { name: "Saved clips" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "A practical guide to web clipping" })).toBeInTheDocument();
    expect(screen.getAllByText("Keep the thing the user deliberately selected.")).toHaveLength(2);
    expect(screen.getByText(/2 selected images/i)).toBeInTheDocument();
    expect(screen.getByText((content) => content.includes("[A practical guide](https://example.com)"))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /open source/i })).toHaveAttribute("href", "https://example.com/articles/web-clipping");
    expect(screen.getByRole("link", { name: /open memo/i })).toHaveAttribute("href", "https://memos.example.com/m/42");

    await user.type(screen.getByRole("searchbox"), "Reference notes");
    expect(await screen.findByRole("heading", { name: "Reference notes" })).toBeInTheDocument();
    expect(screen.getAllByText("A plain page save")).toHaveLength(2);
  });

  it("walks the list with the arrow keys, showing each clip", async () => {
    const { user } = renderWithUser(<ClipHistory />);
    const list = within(await screen.findByRole("navigation", { name: "Saved clips" }));
    const [latest, older] = list.getAllByRole("button");

    latest?.focus();
    await user.keyboard("{ArrowDown}");
    expect(older).toHaveFocus();
    expect(older).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("heading", { name: "Reference notes" })).toBeInTheDocument();

    // The ends hold, and Home returns to the newest clip.
    await user.keyboard("{ArrowDown}");
    expect(older).toHaveFocus();
    await user.keyboard("{Home}");
    expect(latest).toHaveFocus();
    expect(latest).toHaveAttribute("aria-current", "true");
  });

  it("clears the history only after confirming, and shows the empty state", async () => {
    const { user } = renderWithUser(<ClipHistory />);
    await user.click(await screen.findByRole("button", { name: "Clear saved clips" }));

    const dialog = await screen.findByRole("alertdialog", { name: "Clear all saved clips?" });
    expect(dialog).toHaveTextContent("Your memos stay in Memos.");
    expect(browserMock.runtime.sendMessage).not.toHaveBeenCalledWith({ type: "CLEAR_CLIP_RECORDS" });

    browserMock.runtime.sendMessage.mockResolvedValue(undefined);
    await user.click(within(dialog).getByRole("button", { name: "Clear saved clips" }));

    expect(browserMock.runtime.sendMessage).toHaveBeenCalledWith({ type: "CLEAR_CLIP_RECORDS" });
    expect(await screen.findByText("No saved clips yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear saved clips" })).not.toBeInTheDocument();
  });

  it("keeps the history when clearing is cancelled or fails", async () => {
    const { user } = renderWithUser(<ClipHistory />);
    await user.click(await screen.findByRole("button", { name: "Clear saved clips" }));
    const dialog = await screen.findByRole("alertdialog");

    browserMock.runtime.sendMessage.mockRejectedValue(new Error("storage unavailable"));
    await user.click(within(dialog).getByRole("button", { name: "Clear saved clips" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Couldn't clear saved clips. Try again.");

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("heading", { name: "A practical guide to web clipping" })).toBeInTheDocument();
  });

  it("says where to read a clip whose text is no longer kept in this browser", async () => {
    browserMock.runtime.sendMessage.mockResolvedValue([
      { ...records[0]!, selection: { markdown: "", imageCount: 2 }, memoContent: "", textTrimmed: true },
    ]);
    renderWithUser(<ClipHistory />);

    expect(await screen.findByRole("heading", { name: "A practical guide to web clipping" })).toBeInTheDocument();
    expect(screen.getByText("This browser no longer keeps the text of this clip. Open the memo to read it.")).toBeInTheDocument();
    expect(screen.queryByText("Your selection")).not.toBeInTheDocument();
    expect(screen.queryByText("Image-only selection")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /open memo/i })).toHaveAttribute("href", "https://memos.example.com/m/42");
  });
});
