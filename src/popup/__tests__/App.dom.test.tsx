import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClipSaveStatus } from "@/lib/clip-records";
import { POPUP_STATE_KEY, type PopupState } from "@/lib/popup-state";
import { App } from "@/popup/App";
import { AudienceMenu } from "@/popup/audience-menu";
import { browserMock, seedStorage, setBrowserLocale } from "@/test/browser-mock";
import { act, renderWithUser, screen, waitFor } from "@/test/render";
import japaneseMessages from "../../../public/_locales/ja/messages.json" with { type: "json" };

// These tests cover the popup's flow, not the editor: a textarea stands in for it with the same
// value/onChange contract (the real editor has its own test in memo-editor.dom.test.tsx).
vi.mock("@usememos/editor/react", () => ({
  MarkdownEditor: ({
    value,
    onChange,
    onSubmit,
    placeholder,
    attributes,
  }: {
    value: string;
    onChange: (markdown: string) => void;
    onSubmit?: (markdown: string) => void;
    placeholder?: string;
    attributes?: Record<string, string>;
  }) => (
    <textarea
      {...attributes}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      // The real editor submits on Mod+Enter and Ctrl+Enter.
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSubmit?.(value);
      }}
    />
  ),
}));

const capture = {
  title: "Hello World",
  url: "https://example.com/post",
  selectionHtml: "<p>Captured body</p>",
};
const identity = { userId: "user_123", displayName: "Steven Li", imageUrl: "https://img.example.com/a.png" };
const readyState: PopupState = {
  status: "ready",
  source: "usememos",
  identity,
  template: null,
  instanceUrl: "https://memos.example.com",
  version: "0.29.1",
  updatedAt: 1,
};

function wireSaveResult(
  result: unknown = { ok: true, webUrl: "https://memos.example.com/memos/1" },
  popupState: PopupState = readyState,
  savedClip: ClipSaveStatus | null = null,
) {
  browserMock.runtime.sendMessage.mockImplementation(async (msg: unknown) => {
    const type = (msg as { type: string }).type;
    if (type === "GET_POPUP_STATE") return popupState;
    if (type === "GET_CLIP_STATUS") return savedClip;
    if (type === "LIST_SPACES") return { ok: true, spaces: [{ name: "spaces/team", title: "Team", icon: { emoji: "💎" } }] };
    if (type === "SAVE_MEMO") return result;
    return undefined;
  });
  browserMock.tabs.query.mockResolvedValue([{ id: 7, title: "Hello World", url: "https://example.com/post" }]);
  browserMock.scripting.executeScript.mockResolvedValue([{ result: capture }]);
}

describe("App — signed-out", () => {
  beforeEach(() => {
    browserMock.tabs.query.mockResolvedValue([{ id: 7 }]);
    browserMock.scripting.executeScript.mockResolvedValue([{ result: capture }]);
    wireSaveResult(undefined, { status: "signed-out", source: null, updatedAt: 1 });
  });

  it("opens settings so the user can choose a connection method", async () => {
    const { user } = renderWithUser(<App />);
    expect(await screen.findByText(/choose how to connect/i)).toBeInTheDocument();
    // Every gate names what is missing before it says what to do.
    expect(screen.getByText("Connect to Memos")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /open settings/i }));
    await waitFor(() => expect(browserMock.runtime.openOptionsPage).toHaveBeenCalled());
  });
});

describe("App — signed-in, no connection", () => {
  beforeEach(() => {
    browserMock.tabs.query.mockResolvedValue([{ id: 7 }]);
    browserMock.scripting.executeScript.mockResolvedValue([{ result: capture }]);
    wireSaveResult(undefined, { status: "disconnected", source: "usememos", identity, template: null, updatedAt: 1 });
  });

  it("prompts to connect and opens the options page", async () => {
    const { user } = renderWithUser(<App />);
    expect(await screen.findByText(/connect your memos instance to start clipping/i)).toBeInTheDocument();
    expect(screen.getByText("Memos is disconnected")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /open settings/i }));
    await waitFor(() => expect(browserMock.runtime.openOptionsPage).toHaveBeenCalled());
  });
});

describe("App — signed-in, unsupported version", () => {
  beforeEach(() => {
    browserMock.tabs.query.mockResolvedValue([{ id: 7 }]);
    browserMock.scripting.executeScript.mockResolvedValue([{ result: capture }]);
    wireSaveResult(undefined, {
      status: "unsupported",
      source: "usememos",
      identity,
      template: null,
      instanceUrl: "https://memos.example.com",
      version: "0.25.9",
      updatedAt: 1,
    });
  });

  it("gates with an upgrade guide link", async () => {
    renderWithUser(<App />);
    expect(await screen.findByText(/unsupported memos version/i)).toBeInTheDocument();
    const upgrade = screen.getByRole("link", { name: /how to upgrade memos/i });
    expect(upgrade).toHaveAttribute("href", "https://www.usememos.com/docs/operations/upgrade");
  });
});

describe("App — signed-in, connected", () => {
  beforeEach(() => {
    wireSaveResult();
  });

  it("uses a custom plain-content template without automatically quoting the selection", async () => {
    wireSaveResult(undefined, { ...readyState, template: "{{content}}" });
    renderWithUser(<App />);
    const editor = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: /memo content/i });
    await waitFor(() => expect(editor.value).toBe("Captured body"));
  });

  it("renders the user badge, the prefilled editor, visibility and save controls", async () => {
    renderWithUser(<App />);
    const editor = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: /memo content/i });
    await waitFor(() => expect(editor.value).toContain("> Captured body"));
    // The prefill is the full composition: quoted selection + linked title.
    expect(editor.value).toContain("[Hello World](https://example.com/post)");
    expect(screen.getByText("Steven Li")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open your Memos instance" })).toHaveAttribute("href", "https://memos.example.com");
    // No per-clip tag input: default tags live in the extension-level template.
    expect(screen.queryByLabelText(/tags/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save to memos/i })).toBeEnabled();
  });

  it("explains every icon-only header action with a tooltip", async () => {
    const { user } = renderWithUser(<App />);

    for (const label of ["Open your Memos instance", "Open saved clips", "Extension settings"]) {
      const action = await screen.findByRole(label === "Open your Memos instance" ? "link" : "button", { name: label });
      await user.hover(action);
      expect(await screen.findByRole("tooltip", { name: label })).toBeInTheDocument();
    }
  });

  it("shows quiet saved metadata and still allows saving again", async () => {
    wireSaveResult({ ok: true, webUrl: "https://memos.example.com/memos/1" }, readyState, {
      memoUrl: "https://memos.example.com/memos/1",
      savedAt: Date.now(),
    });
    renderWithUser(<App />);

    const openMemo = await screen.findByRole("link", { name: /open memo/i });
    expect(openMemo).toHaveAttribute("href", "https://memos.example.com/memos/1");
    expect(openMemo.closest('[role="status"]')).toHaveTextContent(/saved/i);
    expect(screen.getByRole("button", { name: /save again/i })).toBeEnabled();
  });

  it("renders popup controls in Japanese", async () => {
    setBrowserLocale("ja", japaneseMessages);
    renderWithUser(<App />);

    expect(await screen.findByRole("button", { name: "Memosに保存" })).toBeEnabled();
    expect(screen.getByRole("textbox", { name: "メモの内容" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /自分のみ/ })).toHaveTextContent("自分のみ");
  });

  it("displays the selected visibility in title case", async () => {
    renderWithUser(<App />);

    const selector = await screen.findByRole("button", { name: "Visibility: Only me" });
    expect(selector).toHaveTextContent("Only me");
    expect(selector).not.toHaveTextContent("PRIVATE");
    expect(selector.querySelector("svg")).toBeInTheDocument();
  });

  it("lists who can see the memo under one heading, each choice with an icon", async () => {
    const { user } = renderWithUser(<App />);
    await waitFor(() =>
      expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: /memo content/i }).value).toContain("Captured body"),
    );
    await user.click(await screen.findByRole("button", { name: "Visibility: Only me" }));

    // Same heading, wording, and order as the audience menu in Memos.
    expect(await screen.findByRole("group", { name: "Who can see this?" })).toBeInTheDocument();
    const options = screen.getAllByRole("menuitemradio");
    expect(options.map((option) => option.textContent)).toEqual(["Only me", "Signed-in users", "Everyone"]);
    for (const option of options) {
      // The name says who can see the memo, so no row carries a second line.
      expect(option).not.toHaveAccessibleDescription();
      expect(option.querySelector("svg")).toBeInTheDocument();
    }
    expect(screen.getByRole("menuitemradio", { name: "Only me" })).toHaveAttribute("aria-checked", "true");

    await user.click(screen.getByRole("menuitemradio", { name: "Signed-in users" }));
    expect(screen.getByRole("button", { name: "Visibility: Signed-in users" })).toHaveTextContent("Signed-in users");
  });

  it("renders from the durable snapshot while live auth reconciliation is still pending", async () => {
    seedStorage({ [POPUP_STATE_KEY]: readyState });
    browserMock.runtime.sendMessage.mockImplementation(async (msg: unknown) => {
      if ((msg as { type: string }).type === "GET_POPUP_STATE") return new Promise(() => {});
      return { ok: true, webUrl: "https://memos.example.com/memos/1" };
    });

    renderWithUser(<App />);
    const editor = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: /memo content/i });
    await waitFor(() => expect(editor.value).toContain("> Captured body"));
  });

  it("keeps edits accessible and disables save when reconciliation signs the user out", async () => {
    seedStorage({ [POPUP_STATE_KEY]: readyState });
    let resolveState: (state: PopupState) => void = () => {};
    const liveState = new Promise<PopupState>((resolve) => {
      resolveState = resolve;
    });
    browserMock.runtime.sendMessage.mockImplementation(async (msg: unknown) => {
      if ((msg as { type: string }).type === "GET_POPUP_STATE") return liveState;
      return { ok: true, webUrl: "https://memos.example.com/memos/1" };
    });

    const { user } = renderWithUser(<App />);
    const editor = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: /memo content/i });
    await user.clear(editor);
    await user.type(editor, "keep this draft");

    await act(async () => resolveState({ status: "signed-out", source: "usememos", updatedAt: 2 }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/you’re signed out/i);
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: /memo content/i }).value).toBe("keep this draft");
    expect(screen.getByRole("button", { name: /save to memos/i })).toBeDisabled();
  });

  it("disables save only when the composed memo is truly empty (no title, url, or content)", async () => {
    browserMock.tabs.query.mockResolvedValue([{ id: 7 }]);
    browserMock.scripting.executeScript.mockResolvedValue([{ result: { title: "", url: "" } }]);
    renderWithUser(<App />);
    await waitFor(() => expect(screen.getByRole("button", { name: /save to memos/i })).toBeDisabled());
  });

  it("announces how many selection images will be attached", async () => {
    browserMock.scripting.executeScript.mockResolvedValue([
      { result: { ...capture, images: ["https://cdn.example.com/a.png", "https://cdn.example.com/b.png"] } },
    ]);
    renderWithUser(<App />);
    expect(await screen.findByText(/2 images from your selection will be attached/i)).toBeInTheDocument();
  });

  it("keeps save enabled on a page with only a title and url — the link-note fallback", async () => {
    browserMock.scripting.executeScript.mockResolvedValue([{ result: { title: "T", url: "https://x.com" } }]);
    browserMock.tabs.query.mockResolvedValue([{ id: 7, title: "T", url: "https://x.com" }]);
    renderWithUser(<App />);
    const editor = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: /memo content/i });
    await waitFor(() => expect(editor.value).toBe("[T](https://x.com)"));
    expect(screen.getByRole("status")).toHaveTextContent(/only the page link was captured/i);
    expect(screen.getByRole("button", { name: /save to memos/i })).toBeEnabled();
  });

  it("explains when a restricted page can only produce a link", async () => {
    browserMock.scripting.executeScript.mockRejectedValue(new Error("Cannot access a chrome:// URL"));
    browserMock.tabs.query.mockResolvedValue([{ id: 7, title: "Extensions", url: "chrome://extensions" }]);
    renderWithUser(<App />);
    expect(await screen.findByText(/browser blocks page access here/i)).toBeInTheDocument();
  });

  it("confirms success in the save button and exposes a persistent memo link", async () => {
    const { user } = renderWithUser(<App />);
    const saveBtn = await screen.findByRole("button", { name: /save to memos/i });
    await waitFor(() => expect(saveBtn).toBeEnabled());
    const editor = screen.getByRole<HTMLTextAreaElement>("textbox", { name: /memo content/i });
    await waitFor(() => expect(editor.value).toContain("> Captured body"));

    await user.click(saveBtn);

    await waitFor(() =>
      expect(browserMock.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SAVE_MEMO", visibility: "PRIVATE" })),
    );
    expect(await screen.findByRole("button", { name: "Saved to Memos" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("link", { name: "Open memo" })).toHaveAttribute("href", "https://memos.example.com/memos/1");
  });

  it("saves from the editor with Ctrl+Enter, once", async () => {
    const { user } = renderWithUser(<App />);
    const saveBtn = await screen.findByRole("button", { name: /save to memos/i });
    await waitFor(() => expect(saveBtn).toBeEnabled());
    expect(saveBtn).toHaveAttribute("aria-keyshortcuts", "Meta+Enter Control+Enter");

    await user.click(screen.getByRole("textbox", { name: /memo content/i }));
    await user.keyboard("{Control>}{Enter}{/Control}");

    expect(await screen.findByRole("button", { name: "Saved to Memos" })).toBeInTheDocument();
    // The confirmation moment ignores the shortcut, as it ignores presses.
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(
      browserMock.runtime.sendMessage.mock.calls.filter(([message]) => (message as { type?: string }).type === "SAVE_MEMO"),
    ).toHaveLength(1);
  });

  it("keeps partial image failures visible instead of hiding them in a toast", async () => {
    wireSaveResult({ ok: true, webUrl: "https://memos.example.com/memos/1", failedImages: 2 });
    const { user } = renderWithUser(<App />);
    const saveBtn = await screen.findByRole("button", { name: /save to memos/i });
    await waitFor(() => expect(saveBtn).toBeEnabled());
    await user.click(saveBtn);

    const partialFailure = await screen.findByText(/saved, but 2 images weren't attached/i);
    expect(partialFailure.closest('[role="status"]')).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open memo" })).toBeInTheDocument();
  });

  it("shows a persistent error with a settings action when the token is rejected", async () => {
    wireSaveResult({ ok: false, errorKind: "unauthorized" });
    const { user } = renderWithUser(<App />);
    const saveBtn = await screen.findByRole("button", { name: /save to memos/i });
    await waitFor(() => expect(saveBtn).toBeEnabled());
    await user.click(saveBtn);

    // Keep the actionable error visible until the connection is repaired.
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Access token rejected");
    expect(alert).toHaveTextContent(/sign in to usememos\.com and reconnect/i);

    // The fix is a button: unauthorized lives in settings.
    await user.click(screen.getByRole("button", { name: /open settings/i }));
    await waitFor(() => expect(browserMock.runtime.openOptionsPage).toHaveBeenCalled());
  });

  it("retries in place from the error state and clears it on success", async () => {
    wireSaveResult({ ok: false, errorKind: "timeout" });
    const { user } = renderWithUser(<App />);
    const saveBtn = await screen.findByRole("button", { name: /save to memos/i });
    await waitFor(() => expect(saveBtn).toBeEnabled());
    await user.click(saveBtn);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Your instance timed out");

    // Retry succeeds → error bar gone, save button confirms success, content was reused (no re-capture).
    wireSaveResult();
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByRole("button", { name: "Saved to Memos" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("names the memo size and the instance's limit when the save exceeds a usage limit", async () => {
    wireSaveResult({ ok: false, errorKind: "quota-exceeded", quota: { metric: "MEMO_CONTENT_BYTES", limit: 8192, usage: 24615 } });
    const { user } = renderWithUser(<App />);
    const saveBtn = await screen.findByRole("button", { name: /save to memos/i });
    await waitFor(() => expect(saveBtn).toBeEnabled());
    await user.click(saveBtn);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Clip too large for your instance");
    expect(alert).toHaveTextContent("This memo is 24.6 kB, and your instance allows 8.2 kB per memo.");
    // The fix is editing the clip, so the retry stays and settings is not offered.
    expect(screen.getByRole("button", { name: /try again/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /open settings/i })).not.toBeInTheDocument();
  });

  it("clears the error when the user edits the content", async () => {
    wireSaveResult({ ok: false, errorKind: "unreachable" });
    const { user } = renderWithUser(<App />);
    const saveBtn = await screen.findByRole("button", { name: /save to memos/i });
    await waitFor(() => expect(saveBtn).toBeEnabled());
    await user.click(saveBtn);
    await screen.findByRole("alert");

    await user.type(screen.getByRole("textbox", { name: /memo content/i }), " edited");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("App — Spaces", () => {
  beforeEach(() => wireSaveResult(undefined, { ...readyState, version: "0.31.0" }));

  it.each(["spaces", "save"] as const)("shows a persistent authentication alert after %s rejects the token", async (failure) => {
    const state = {
      ...readyState,
      source: "direct" as const,
      identity: { ...identity, memosUserName: "users/steven" },
      version: "26.10.18-dev.3bea6df",
    };
    wireSaveResult({ ok: false, errorKind: "unauthorized" }, state);
    if (failure === "spaces") {
      browserMock.runtime.sendMessage.mockImplementation(async (message: unknown) => {
        const type = (message as { type: string }).type;
        if (type === "GET_POPUP_STATE") return state;
        if (type === "LIST_SPACES") return { ok: false, errorKind: "unauthorized" };
        return null;
      });
    }
    const { user } = renderWithUser(<App />);
    const editor = await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Memo content" });
    if (failure === "save") {
      await waitFor(() => expect(editor.value).toContain("Captured body"));
      await user.click(screen.getByRole("button", { name: "Save to Memos" }));
    }
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Access token rejected");
    expect(alert).toHaveTextContent("Replace the token in extension settings.");
    expect(screen.getByRole("button", { name: "Save to Memos" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();

    await user.type(editor, " My draft");
    expect(screen.getByRole("alert")).toHaveTextContent("Access token rejected");
    expect(editor.value).toContain("My draft");
    await user.click(screen.getByRole("button", { name: "Open settings" }));
    await waitFor(() => expect(browserMock.runtime.openOptionsPage).toHaveBeenCalledOnce());
  });

  it("selects a Space through the submenu, offers Space visibility, and removes it by selecting it again", async () => {
    const { user } = renderWithUser(<App />);
    await user.click(await screen.findByRole("button", { name: "Visibility: Only me" }));
    expect(screen.queryByRole("menuitemradio", { name: /Space members/ })).not.toBeInTheDocument();
    (await screen.findByRole("menuitem", { name: /Add to space/i })).focus();
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Team" })).toHaveFocus());
    await user.keyboard("{Enter}");
    const trigger = await screen.findByRole("button", { name: "Visibility: Team · Only me" });
    expect(trigger).toHaveTextContent("Team");
    // The Space's emoji is drawn one way: as the trigger's leading icon, with no box of its own…
    const triggerGlyph = trigger.querySelector(".space-emoji");
    expect(triggerGlyph).toHaveTextContent("💎");
    expect(trigger.firstElementChild).toBe(triggerGlyph);
    await user.click(trigger);
    // …and the same element in the menu row that names the Space.
    const rowGlyph = (await screen.findByRole("menuitem", { name: "Team" })).querySelector(".space-emoji");
    expect(rowGlyph).toHaveTextContent("💎");
    expect(rowGlyph?.className).toBe(triggerGlyph?.className);
    await user.click(await screen.findByRole("menuitemradio", { name: /Space members/ }));
    await user.click(await screen.findByRole("button", { name: "Visibility: Team · Space members" }));
    (await screen.findByRole("menuitem", { name: "Team" })).focus();
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Remove from Team" })).toHaveFocus());
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("button", { name: "Visibility: Only me" })).toBeInTheDocument();
  });

  it("opens the Space submenu with the keyboard and returns focus after selection", async () => {
    const { user } = renderWithUser(<App />);
    const trigger = await screen.findByRole("button", { name: "Visibility: Only me" });
    trigger.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("menu");
    await user.keyboard("{End}");
    await waitFor(() => expect(screen.getByRole("menuitem", { name: /Add to space/i })).toHaveFocus());
    await user.keyboard("{ArrowRight}");
    const team = await screen.findByRole("menuitem", { name: "Team" });
    await waitFor(() => expect(team).toHaveFocus());
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("button", { name: "Visibility: Team · Only me" })).toHaveFocus();
  });

  it("opens settings when the Space list reports a rejected token", async () => {
    const { user } = renderWithUser(
      <AudienceMenu
        visibility="PRIVATE"
        onVisibilityChange={() => {}}
        onSpaceChange={() => {}}
        spaces={{ status: "error", items: [], errorKind: "unauthorized" }}
        supportsSpaces
        onRetry={() => {}}
        onOpenSettings={() => void browserMock.runtime.openOptionsPage()}
      />,
    );
    const trigger = await screen.findByRole("button", { name: "Visibility: Only me" });
    act(() => trigger.focus());
    await user.keyboard("{Enter}");
    const submenu = await screen.findByRole("menuitem", { name: /Add to space/i });
    act(() => submenu.focus());
    await user.keyboard("{ArrowRight}");
    const repair = await screen.findByRole("menuitem", { name: "Access token rejected" });
    expect(repair).toHaveAccessibleDescription("Open settings");
    expect(screen.queryByText("Retry")).not.toBeInTheDocument();
    act(() => repair.focus());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(browserMock.runtime.openOptionsPage).toHaveBeenCalledOnce());
  });

  it("shows a retry action for a failed list instead of treating it as an empty list", async () => {
    let fail = true;
    browserMock.runtime.sendMessage.mockImplementation(async (msg: unknown) => {
      const type = (msg as { type: string }).type;
      if (type === "GET_POPUP_STATE") return { ...readyState, version: "0.31.0" };
      if (type === "LIST_SPACES")
        return fail ? { ok: false, errorKind: "timeout" } : { ok: true, spaces: [{ name: "spaces/team", title: "Team" }] };
      return null;
    });
    const { user } = renderWithUser(<App />);
    await user.click(await screen.findByRole("button", { name: "Visibility: Only me" }));
    (await screen.findByRole("menuitem", { name: /Add to space/i })).focus();
    await user.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Couldn’t load Spaces" })).toHaveFocus());
    expect(screen.getByRole("menuitem", { name: "Couldn’t load Spaces" })).toHaveAccessibleDescription("Retry");
    fail = false;
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("menuitem", { name: "Team" })).toBeInTheDocument();
  });
});
