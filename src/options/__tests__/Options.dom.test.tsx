import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectionStateResult } from "@/lib/messages";
import { DEFAULT_TEMPLATE } from "@/lib/template";
import { CLIP_TEMPLATE_KEY } from "@/lib/template-settings";
import { Options } from "@/options/Options";
import { oauthUserWithMemos, setMockOAuthUser } from "@/test/auth-mock";
import { browserMock, setBrowserLocale } from "@/test/browser-mock";
import { renderWithUser, screen, waitFor, within } from "@/test/render";
import simplifiedChineseMessages from "../../../public/_locales/zh_CN/messages.json" with { type: "json" };

vi.mock("@/auth/auth-provider", () => import("@/test/auth-mock"));

type Conn = {
  source: "direct" | "usememos" | null;
  instanceUrl: string | null;
  version: string | null;
  displayName: string | null;
  status: "disconnected" | "invalid" | "unsupported" | "error" | "ready";
  isChecking: boolean;
  verificationError: ConnectionStateResult["verificationError"];
  isUsingCachedVersion: boolean;
  reverify: ReturnType<typeof vi.fn>;
};

const baseConn = (over: Partial<Conn> = {}): Conn => ({
  source: null,
  instanceUrl: null,
  version: null,
  displayName: null,
  status: "disconnected",
  isChecking: false,
  verificationError: null,
  isUsingCachedVersion: false,
  reverify: vi.fn(async () => null),
  ...over,
});

const readyConn = (source: "direct" | "usememos" = "usememos"): Conn =>
  baseConn({
    source,
    instanceUrl: "https://memos.example.com",
    version: "0.29.1",
    displayName: source === "direct" ? "Steven" : "Steven Li",
    status: "ready",
  });

let active: Conn;
let cloud: Conn;
vi.mock("@/hooks/use-memos-connection", () => ({
  useMemosConnection: (source: "active" | "usememos" = "active") => (source === "usememos" ? cloud : active),
}));

describe("Options connection methods", () => {
  beforeEach(() => {
    sessionStorage.clear();
    setMockOAuthUser(null);
    active = baseConn();
    cloud = baseConn({ source: "usememos" });
    browserMock.runtime.sendMessage.mockImplementation(async (message: unknown) => {
      const type = (message as { type?: string }).type;
      if (type === "CONNECT_DIRECT" || type === "ACTIVATE_USEMEMOS_CONNECTION") {
        return {
          ok: true,
          state: {
            source: type === "CONNECT_DIRECT" ? "direct" : "usememos",
            instanceUrl: "https://memos.example.com",
            version: "0.29.1",
            displayName: "Steven",
            status: "ready",
            verificationError: null,
            isUsingCachedVersion: false,
          },
        };
      }
      return undefined;
    });
  });

  it("shows the method choice first and recommends the direct connection", () => {
    renderWithUser(<Options />);

    expect(screen.getByText("Choose how to connect")).toBeInTheDocument();
    const direct = screen.getByRole("button", { name: "Connect directly" });
    const account = screen.getByRole("button", { name: /continue with usememos\.com/i });
    // Direct is listed first and is the only option carrying the badge.
    expect(direct.compareDocumentPosition(account) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const badge = screen.getByText("Recommended");
    expect(badge.compareDocumentPosition(direct) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Direct connection").parentElement).toContainElement(badge);
    expect(screen.getByText(/use it after signing in on other devices/i)).toBeInTheDocument();
    expect(screen.getByText(/personal access token/i)).toBeInTheDocument();
    expect(screen.queryByText(/connection information stays in this browser/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Instance URL")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Access token")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Language" })).toHaveTextContent("Browser language");
    expect(screen.queryByRole("link", { name: /open memos/i })).not.toBeInTheDocument();
  });

  it("persists a language choice and applies it immediately", async () => {
    const { user } = renderWithUser(<Options />);

    await user.click(screen.getByRole("combobox", { name: "Language" }));
    await user.click(await screen.findByRole("option", { name: "Español" }));

    expect(await screen.findByText("Elige cómo conectarte")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Idioma" })).toHaveTextContent("Español");
    expect(browserMock.storage.local.set).toHaveBeenCalledWith({ localePreferenceV1: "es" });
  });

  it("keeps the current language and reports a persistence failure", async () => {
    browserMock.storage.local.set.mockRejectedValueOnce(new Error("storage unavailable"));
    const { user } = renderWithUser(<Options />);

    await user.click(screen.getByRole("combobox", { name: "Language" }));
    await user.click(await screen.findByRole("option", { name: "Español" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The language preference couldn't be saved");
    expect(screen.getByText("Choose how to connect")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Language" })).toHaveTextContent("Browser language");
  });

  it("renders the connection choices in Simplified Chinese", () => {
    setBrowserLocale("zh-CN", simplifiedChineseMessages);
    renderWithUser(<Options />);

    expect(screen.getByText("选择连接方式")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "直接连接" })).toBeInTheDocument();
  });

  it("shows URL and PAT fields only after choosing direct connection", async () => {
    const { user } = renderWithUser(<Options />);
    await user.click(screen.getByRole("button", { name: "Connect directly" }));

    expect(screen.getByLabelText("Instance URL")).toBeInTheDocument();
    expect(screen.getByLabelText("Access token")).toHaveAttribute("type", "password");
    expect(screen.getByRole("button", { name: /back to connection methods/i })).toBeInTheDocument();
  });

  it("returns from direct setup to the method choice", async () => {
    const { user } = renderWithUser(<Options />);
    await user.click(screen.getByRole("button", { name: "Connect directly" }));
    await user.click(screen.getByRole("button", { name: /back to connection methods/i }));

    expect(screen.getByRole("button", { name: /continue with usememos\.com/i })).toBeInTheDocument();
    expect(screen.queryByLabelText("Access token")).not.toBeInTheDocument();
  });

  it("validates and sends direct credentials only to the background", async () => {
    const { user } = renderWithUser(<Options />);
    await user.click(screen.getByRole("button", { name: "Connect directly" }));
    await user.type(screen.getByLabelText("Instance URL"), "https://memos.example.com/");
    await user.type(screen.getByLabelText("Access token"), "memos_pat_secret");
    await user.click(screen.getByRole("button", { name: /test and save/i }));

    await waitFor(() =>
      expect(browserMock.runtime.sendMessage).toHaveBeenCalledWith({
        type: "CONNECT_DIRECT",
        instanceUrl: "https://memos.example.com",
        accessToken: "memos_pat_secret",
      }),
    );
    expect(active.reverify).toHaveBeenCalled();
  });

  it("submits direct setup with Enter and shows a missing value under its own field", async () => {
    const { user } = renderWithUser(<Options />);
    await user.click(screen.getByRole("button", { name: "Connect directly" }));
    await user.type(screen.getByLabelText("Instance URL"), "https://memos.example.com{Enter}");

    const token = screen.getByLabelText("Access token");
    expect(await screen.findByText("Enter a personal access token.")).toBeInTheDocument();
    expect(token).toHaveFocus();
    expect(screen.queryByText(/enter a complete http/i)).not.toBeInTheDocument();
    expect(token).toHaveAccessibleDescription(/enter a personal access token/i);
    expect(browserMock.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "CONNECT_DIRECT" }));

    await user.type(token, "memos_pat_secret{Enter}");
    await waitFor(() =>
      expect(browserMock.runtime.sendMessage).toHaveBeenCalledWith({
        type: "CONNECT_DIRECT",
        instanceUrl: "https://memos.example.com",
        accessToken: "memos_pat_secret",
      }),
    );
  });

  const failDirectConnection = (failure: { errorKind: string; version?: string }) => {
    browserMock.runtime.sendMessage.mockImplementation(async (message: unknown) =>
      (message as { type?: string }).type === "CONNECT_DIRECT" ? { ok: false, ...failure } : undefined,
    );
  };
  const submitDirect = async (user: ReturnType<typeof renderWithUser>["user"], url: string) => {
    await user.click(screen.getByRole("button", { name: "Connect directly" }));
    await user.type(screen.getByLabelText("Instance URL"), url);
    await user.type(screen.getByLabelText("Access token"), "memos_pat_secret{Enter}");
  };

  it("accepts a bare host as an https address and shows the address it tested", async () => {
    const { user } = renderWithUser(<Options />);
    await submitDirect(user, "memos.example.com");

    await waitFor(() =>
      expect(browserMock.runtime.sendMessage).toHaveBeenCalledWith({
        type: "CONNECT_DIRECT",
        instanceUrl: "https://memos.example.com",
        accessToken: "memos_pat_secret",
      }),
    );
    expect(screen.queryByText(/enter a complete http/i)).not.toBeInTheDocument();
  });

  it("keeps the form and its values after an unsupported version, with the outcome under the button", async () => {
    failDirectConnection({ errorKind: "unsupported-version", version: "0.24.0" });
    const { user } = renderWithUser(<Options />);
    await submitDirect(user, "memos.example.com");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Unsupported Memos version");
    expect(alert).toHaveTextContent("Your instance is running 0.24.0.");
    expect(within(alert).getByRole("link", { name: "How to upgrade Memos" })).toBeInTheDocument();
    // One fix is a sentence, not a list of one.
    expect(within(alert).queryByRole("list")).not.toBeInTheDocument();
    // Neither value was at fault, so neither is marked or lost.
    expect(screen.getByLabelText("Instance URL")).toHaveValue("https://memos.example.com");
    expect(screen.getByLabelText("Instance URL")).not.toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Access token")).toHaveValue("memos_pat_secret");
    expect(screen.getByLabelText("Access token")).not.toHaveAttribute("aria-invalid", "true");
    const submit = screen.getByRole("button", { name: /test and save/i });
    expect(submit.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // After the upgrade, the same details are checked again from the notice.
    await user.click(within(alert).getByRole("button", { name: "Check again" }));
    await waitFor(() =>
      expect(
        browserMock.runtime.sendMessage.mock.calls.filter(([message]) => (message as { type?: string }).type === "CONNECT_DIRECT"),
      ).toHaveLength(2),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Unsupported Memos version");
  });

  it("marks the token field and selects it when the instance rejects the token", async () => {
    failDirectConnection({ errorKind: "unauthorized" });
    const { user } = renderWithUser(<Options />);
    await submitDirect(user, "https://memos.example.com");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Access token rejected");
    expect(within(alert).queryByRole("button", { name: "Check again" })).not.toBeInTheDocument();
    // The reader is already in settings with the token field selected, so only the next step is named.
    expect(alert).not.toHaveTextContent(/replace the token in extension settings/i);
    expect(within(alert).getByRole("link", { name: "Create a token in Memos settings" })).toHaveAttribute(
      "href",
      "https://memos.example.com/setting#access-token",
    );
    const token = screen.getByLabelText<HTMLInputElement>("Access token");
    expect(token).toHaveAttribute("aria-invalid", "true");
    expect(token).toHaveFocus();
    expect(screen.getByLabelText("Instance URL")).not.toHaveAttribute("aria-invalid", "true");

    // Typing the replacement clears the mark and the notice at once.
    await user.type(token, "x");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(token).not.toHaveAttribute("aria-invalid", "true");
  });

  it("offers to open the instance and check again when it cannot be reached", async () => {
    failDirectConnection({ errorKind: "unreachable" });
    const { user } = renderWithUser(<Options />);
    await submitDirect(user, "memos.example.com");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't reach your instance");
    expect(within(alert).getByRole("link", { name: "Open your Memos instance" })).toHaveAttribute("href", "https://memos.example.com");
    expect(within(alert).getByRole("button", { name: "Check again" })).toBeInTheDocument();
  });

  it("does not send remote HTTP credentials before explicit confirmation", async () => {
    const { user } = renderWithUser(<Options />);
    await user.click(screen.getByRole("button", { name: "Connect directly" }));
    await user.type(screen.getByLabelText("Instance URL"), "http://memos.lan");
    await user.type(screen.getByLabelText("Access token"), "memos_pat_secret");
    await user.click(screen.getByRole("button", { name: /test and save/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/connection is not encrypted/i);
    expect(browserMock.runtime.sendMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "CONNECT_DIRECT" }));

    await user.click(screen.getByRole("button", { name: /continue with http/i }));
    await waitFor(() =>
      expect(browserMock.runtime.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "CONNECT_DIRECT", allowInsecureHttp: true }),
      ),
    );
  });

  it.each(["0.25.9", null])("shows the unsupported direct version when available (%s)", async (version) => {
    browserMock.runtime.sendMessage.mockResolvedValueOnce({ ok: false, errorKind: "unsupported-version", ...(version ? { version } : {}) });
    const { user } = renderWithUser(<Options />);
    await user.click(screen.getByRole("button", { name: "Connect directly" }));
    await user.type(screen.getByLabelText("Instance URL"), "https://memos.example.com");
    await user.type(screen.getByLabelText("Access token"), "test-token");
    await user.click(screen.getByRole("button", { name: /test and save/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Unsupported Memos version");
    if (version) expect(alert).toHaveTextContent(`Your instance is running ${version}.`);
    else expect(alert).not.toHaveTextContent("Your instance is running");
    expect(within(alert).getByRole("link", { name: "How to upgrade Memos" })).toBeInTheDocument();

    browserMock.runtime.sendMessage.mockResolvedValueOnce({ ok: false, errorKind: "unauthorized" });
    await user.click(screen.getByRole("button", { name: /test and save/i }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Access token rejected"));
    expect(screen.getByRole("alert")).not.toHaveTextContent("Your instance is running");
  });

  it("shows the unsupported version from the usememos.com connection", () => {
    setMockOAuthUser(oauthUserWithMemos());
    active = baseConn({ source: "usememos" });
    cloud = baseConn({ source: "usememos", status: "unsupported", version: "0.25.9" });
    renderWithUser(<Options />);
    expect(screen.getByRole("alert")).toHaveTextContent("Your instance is running 0.25.9.");
    // The saved destination is fine and the instance is too old: checking again comes first, and
    // nothing sends the reader off to redo the connection.
    const checkAgain = screen.getByRole("button", { name: "Check again" });
    const connect = screen.getByRole("link", { name: /connect on usememos\.com/i });
    expect(checkAgain.compareDocumentPosition(connect) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/connect or repair your destination/i)).not.toBeInTheDocument();
  });

  it("leads with connecting on usememos.com when the account has no usable destination", () => {
    setMockOAuthUser(oauthUserWithMemos());
    active = baseConn({ source: "usememos" });
    cloud = baseConn({ source: "usememos", status: "invalid" });
    renderWithUser(<Options />);
    expect(screen.getByRole("alert")).toHaveTextContent("The saved connection is incomplete");
    const connect = screen.getByRole("link", { name: /connect on usememos\.com/i });
    const checkAgain = screen.getByRole("button", { name: "Check again" });
    expect(connect.compareDocumentPosition(checkAgain) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(/connect or repair your destination/i)).toBeInTheDocument();
  });

  it("shows source-aware direct token recovery", async () => {
    browserMock.runtime.sendMessage.mockResolvedValueOnce({ ok: false, errorKind: "unauthorized" });
    const { user } = renderWithUser(<Options />);
    await user.click(screen.getByRole("button", { name: "Connect directly" }));
    await user.type(screen.getByLabelText("Instance URL"), "https://memos.example.com");
    await user.type(screen.getByLabelText("Access token"), "bad-token");
    await user.click(screen.getByRole("button", { name: /test and save/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/access token rejected/i);
    expect(alert).toHaveTextContent(/create a new token in your memos user settings/i);
    expect(alert).not.toHaveTextContent(/sign in to usememos\.com/i);
  });

  it("selects the recommended source before starting OAuth", async () => {
    const { user } = renderWithUser(<Options />);
    await user.click(screen.getByRole("button", { name: /continue with usememos\.com/i }));

    expect(browserMock.runtime.sendMessage).toHaveBeenCalledWith({ type: "SELECT_USEMEMOS_SOURCE" });
    expect(screen.getByRole("button", { name: /^sign in with usememos\.com$/i })).toBeInTheDocument();
  });

  it("starts the existing OAuth flow from the selected usememos.com view", async () => {
    const { user } = renderWithUser(<Options />);
    await user.click(screen.getByRole("button", { name: /continue with usememos\.com/i }));
    await user.click(screen.getByRole("button", { name: /^sign in with usememos\.com$/i }));

    await waitFor(() => expect(browserMock.runtime.sendMessage).toHaveBeenCalledWith({ type: "OPEN_SIGN_IN" }));
  });

  it("shows an actionable error when usememos.com activation fails", async () => {
    setMockOAuthUser(oauthUserWithMemos());
    active = baseConn({ source: "usememos" });
    cloud = readyConn("usememos");
    browserMock.runtime.sendMessage.mockImplementation(async (message: unknown) =>
      (message as { type?: string }).type === "ACTIVATE_USEMEMOS_CONNECTION" ? { ok: false, errorKind: "unauthorized" } : undefined,
    );
    const { user } = renderWithUser(<Options />);

    await user.click(screen.getByRole("button", { name: /finish setup/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/access token rejected/i);
    expect(alert).toHaveTextContent(/sign in to usememos\.com and reconnect/i);
  });

  it("links a signed-in account to the existing usememos.com connection manager", () => {
    setMockOAuthUser(oauthUserWithMemos());
    active = baseConn({ source: "usememos" });
    cloud = baseConn({ source: "usememos" });
    renderWithUser(<Options />);

    expect(screen.getByRole("link", { name: /connect on usememos\.com/i })).toHaveAttribute(
      "href",
      "https://usememos.com/settings/connections?source=web-clipper",
    );
    expect(screen.queryByLabelText("Access token")).not.toBeInTheDocument();
  });

  it.each(["usememos", "direct"] as const)("shows a sanitized ready summary for %s", (source) => {
    if (source === "usememos") setMockOAuthUser(oauthUserWithMemos());
    active = readyConn(source);
    renderWithUser(<Options />);

    expect(screen.getByText("0.29.1")).toBeInTheDocument();
    expect(screen.getByText(source === "direct" ? "Direct" : "usememos.com")).toBeInTheDocument();
    expect(screen.queryByLabelText("Access token")).not.toBeInTheDocument();
    const connectedSection = screen.getByText("Memos connected").parentElement!;
    expect(within(connectedSection).getByRole("link", { name: "memos.example.com" })).toHaveAttribute("href", "https://memos.example.com");
    expect(within(connectedSection).queryByRole("link", { name: /open memos/i })).not.toBeInTheDocument();
    expect(within(connectedSection).queryByText("Connected")).not.toBeInTheDocument();
    expect(within(connectedSection).queryByText("This browser")).not.toBeInTheDocument();
    expect(screen.queryByText("Connection uses HTTP")).not.toBeInTheDocument();
  });

  it("shows a non-blocking HTTP warning while keeping connection errors separate", async () => {
    active = { ...readyConn("direct"), instanceUrl: "http://localhost:5230", verificationError: "unauthorized" };
    const { rerender } = renderWithUser(<Options />);

    const warning = screen.getByRole("status");
    expect(warning).toHaveTextContent("Connection uses HTTP");
    expect(warning).toHaveTextContent("Your access token and clips are sent without TLS encryption.");
    // The HTTP notice is a warning, not part of the error.
    expect(screen.getByRole("alert")).toHaveTextContent("Access token rejected");
    expect(screen.getByRole("alert")).not.toHaveTextContent("Connection uses HTTP");

    active.verificationError = null;
    rerender(<Options />);
    expect(screen.getByText("Memos connected")).toBeInTheDocument();
    expect(await screen.findByLabelText("Template")).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("Connection uses HTTP");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("opens the same method choice when changing a ready connection", async () => {
    active = readyConn("direct");
    const { user } = renderWithUser(<Options />);
    await user.click(screen.getByRole("button", { name: /change connection/i }));

    expect(screen.getByText("Recommended")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /connect directly/i })).toBeInTheDocument();
  });

  it("confirms a disconnect in a dialog and leaves the connection alone on cancel", async () => {
    active = readyConn("direct");
    const { user } = renderWithUser(<Options />);

    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Disconnect this browser from Memos?" });
    expect(dialog).toHaveTextContent("This does not revoke a direct token on the Memos server.");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(browserMock.runtime.sendMessage).not.toHaveBeenCalledWith({ type: "DISCONNECT_CONNECTION" });

    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(browserMock.runtime.sendMessage).toHaveBeenCalledWith({ type: "DISCONNECT_CONNECTION" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("saves the template with Ctrl+Enter from its editor", async () => {
    active = readyConn("direct");
    const { user } = renderWithUser(<Options />);
    const editor = await screen.findByLabelText("Template");
    await user.clear(editor);
    await user.type(editor, "Shortcut saved{Control>}{Enter}{/Control}");

    await waitFor(() => expect(browserMock.storage.local.set).toHaveBeenCalledWith({ [CLIP_TEMPLATE_KEY]: "Shortcut saved" }));
  });

  it("offers a way out of changing a ready connection, and Back returns to the methods", async () => {
    active = readyConn("direct");
    const { user } = renderWithUser(<Options />);
    expect(screen.queryByText(/choose one source/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Change connection" }));
    expect(screen.getByText(/choose one source/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Connect directly" }));
    // The prompt to choose belongs to the choice, not to the form of a chosen method.
    expect(screen.queryByText(/choose one source/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /back to connection methods/i }));
    await user.click(screen.getByRole("button", { name: "Keep current connection" }));
    expect(screen.getByText("Memos connected")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Connect directly" })).not.toBeInTheDocument();
  });

  it("has no way back on the first-run method choice", () => {
    renderWithUser(<Options />);
    expect(screen.queryByRole("button", { name: "Keep current connection" })).not.toBeInTheDocument();
  });

  it("shows the template preview and its save action before the placeholder reference", async () => {
    active = readyConn("direct");
    renderWithUser(<Options />);
    const editor = await screen.findByLabelText("Template");
    const preview = screen.getByText(/how it lands in memos/i);
    const save = screen.getByRole("button", { name: /save template/i });
    const reference = screen.getByRole("table", { name: "Placeholder reference" });
    for (const [before, after] of [
      [editor, preview],
      [preview, save],
      [save, reference],
    ] as const) {
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("keeps the template locked until either source is ready", () => {
    renderWithUser(<Options />);
    expect(screen.queryByLabelText("Template")).not.toBeInTheDocument();
    expect(screen.getByText(/connect a supported Memos instance first/i)).toBeInTheDocument();
  });

  it("unlocks and saves the local template for a direct connection", async () => {
    active = readyConn("direct");
    const { user } = renderWithUser(<Options />);
    const editor = await screen.findByLabelText("Template");
    await user.clear(editor);
    await user.type(editor, "Saved locally");
    await user.click(screen.getByRole("button", { name: /save template/i }));

    await waitFor(() => expect(browserMock.storage.local.set).toHaveBeenCalledWith({ [CLIP_TEMPLATE_KEY]: "Saved locally" }));
  });

  it("lets the template quote prefix control the preview and persists the raw-content choice", async () => {
    active = readyConn("direct");
    const { user, container, unmount } = renderWithUser(<Options />);
    const editor = await screen.findByLabelText("Template");
    expect(editor).toHaveValue(DEFAULT_TEMPLATE);
    expect(container.querySelectorAll("blockquote")).toHaveLength(1);
    expect(container.querySelector("blockquote")).toHaveTextContent("The quick brown fox jumps over the lazy dog.");
    expect(container.querySelector("blockquote")).not.toHaveTextContent("> The quick");

    await user.clear(editor);
    await user.paste("{{content}}");
    expect(container.querySelector("blockquote")).toBeNull();
    expect(screen.getByText("The quick brown fox jumps over the lazy dog.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /save template/i }));
    await waitFor(() => expect(browserMock.storage.local.set).toHaveBeenCalledWith({ [CLIP_TEMPLATE_KEY]: "{{content}}" }));

    unmount();
    const reopened = renderWithUser(<Options />);
    expect(await screen.findByLabelText("Template")).toHaveValue("{{content}}");
    expect(reopened.container.querySelector("blockquote")).toBeNull();
  });

  it("keeps the rejected connection available for repair without claiming it is connected", async () => {
    active = readyConn("direct");
    active.verificationError = "unauthorized";
    const { user } = renderWithUser(<Options />);

    expect(screen.queryByText("Memos connected")).not.toBeInTheDocument();
    expect(screen.getByText("Connect to Memos")).toBeInTheDocument();
    expect(screen.getByText("Access token rejected")).toBeInTheDocument();
    expect(screen.queryByLabelText("Template")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Change connection" }));
    await user.click(screen.getByRole("button", { name: "Connect directly" }));
    expect(screen.getByLabelText("Instance URL")).toHaveValue("https://memos.example.com");
    expect(screen.getByLabelText("Access token")).toHaveValue("");
  });

  it("keeps cached diagnostics visible during a live direct timeout", () => {
    active = readyConn("direct");
    active.verificationError = "timeout";
    active.isUsingCachedVersion = true;
    renderWithUser(<Options />);

    expect(screen.getByText(/instance timed out/i)).toBeInTheDocument();
    expect(screen.getByText("Direct")).toBeInTheDocument();
    expect(screen.getByText("Last verified")).toBeInTheDocument();
    expect(screen.queryByText("Connected")).not.toBeInTheDocument();
  });
});
