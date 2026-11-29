import { beforeEach, describe, expect, it, vi } from "vitest";
import { browserMock, setBrowserLocale } from "@/test/browser-mock";
import frenchMessages from "../../public/_locales/fr/messages.json" with { type: "json" };

// Content script registers its message listeners on the shared browser mock at import.
beforeEach(async () => {
  await import("@/content");
  document.title = "Test Article";
  document.body.innerHTML = "<article><h1>Headline</h1><p>Some body copy here.</p></article>";
});

describe("content script — SHOW_SAVE_RESULT", () => {
  it("renders a success toast with an Open link in a shadow root", async () => {
    await browserMock.runtime.onMessage.emitFirst({
      type: "SHOW_SAVE_RESULT",
      ok: true,
      title: "Saved to Memos",
      webUrl: "https://memos.example.com/memos/7",
    });

    const host = document.querySelector("div[style*='2147483647']");
    expect(host).not.toBeNull();
    const shadow = (host as HTMLElement).shadowRoot!;
    expect(shadow.textContent).toContain("Saved to Memos");
    const link = shadow.querySelector("a")!;
    expect(link.href).toBe("https://memos.example.com/memos/7");
    expect(link.textContent).toBe("Open");
  });

  it("localizes the toast action without changing the host page", async () => {
    setBrowserLocale("fr", frenchMessages);
    document.documentElement.lang = "en";
    await browserMock.runtime.onMessage.emitFirst({
      type: "SHOW_SAVE_RESULT",
      ok: true,
      title: "Enregistré dans Memos",
      webUrl: "https://memos.example.com/memos/8",
    });

    const host = document.querySelector("div[style*='2147483647']") as HTMLElement;
    expect(host.shadowRoot?.querySelector("a")?.textContent).toBe("Ouvrir");
    expect(document.documentElement.lang).toBe("en");
  });

  it("renders an error toast without a link and replaces a previous toast", async () => {
    await browserMock.runtime.onMessage.emitFirst({ type: "SHOW_SAVE_RESULT", ok: true, title: "Saved to Memos" });
    await browserMock.runtime.onMessage.emitFirst({ type: "SHOW_SAVE_RESULT", ok: false, title: "Access token rejected" });

    const hosts = document.querySelectorAll("div[style*='2147483647']");
    expect(hosts.length).toBe(1);
    const shadow = (hosts[0] as HTMLElement).shadowRoot!;
    expect(shadow.textContent).toContain("Access token rejected");
    expect(shadow.querySelector("a")).toBeNull();
    expect(shadow.querySelector(".toast")?.className).toContain("err");
  });
});

describe("content script — repeated injection", () => {
  it("retires the previous run so a second save answers once and leaves one toast", async () => {
    await browserMock.runtime.onMessage.emitFirst({ type: "SHOW_SAVE_RESULT", ok: true, title: "First save" });
    const listenersBefore = browserMock.runtime.onMessage.listeners.size;

    // The background injects the file again on every context-menu save; a query string makes
    // the module run a second time here, as a second injection does in the page.
    const reinjected = "@/content?reinjected";
    await import(/* @vite-ignore */ reinjected);

    expect(browserMock.runtime.onMessage.listeners.size).toBe(listenersBefore);
    expect(document.querySelector("div[style*='2147483647']")).toBeNull();

    await browserMock.runtime.onMessage.emit({ type: "SHOW_SAVE_RESULT", ok: true, title: "Second save" });
    const hosts = document.querySelectorAll("div[style*='2147483647']");
    expect(hosts.length).toBe(1);
    expect((hosts[0] as HTMLElement).shadowRoot?.textContent).toContain("Second save");
  });
});

describe("content script — toast theme", () => {
  it.each([
    [true, "dark"],
    [false, "light"],
  ])("styles the toast with ui tokens and follows a system dark preference of %s", async (dark, theme) => {
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: dark }));
    await browserMock.runtime.onMessage.emitFirst({ type: "SHOW_SAVE_RESULT", ok: true, title: "Saved to Memos" });

    const shadow = (document.querySelector("div[style*='2147483647']") as HTMLElement).shadowRoot!;
    expect(window.matchMedia).toHaveBeenCalledWith("(prefers-color-scheme: dark)");
    expect(shadow.querySelector<HTMLElement>(".toast")?.dataset.theme).toBe(theme);
    expect(shadow.querySelector("style")?.textContent).toContain("--mu-surface");
  });
});

describe("content script — CLEAR_SELECTION", () => {
  it("removes the active selection and blurs the focused element", async () => {
    document.body.innerHTML = "<p>hello world</p><input id='f' />";
    const input = document.getElementById("f") as HTMLInputElement;
    input.focus();
    const range = document.createRange();
    range.selectNodeContents(document.querySelector("p")!);
    window.getSelection()?.addRange(range);
    expect(window.getSelection()?.rangeCount).toBe(1);

    await browserMock.runtime.onMessage.emitFirst({ type: "CLEAR_SELECTION" });

    expect(window.getSelection()?.rangeCount).toBe(0);
    expect(document.activeElement).not.toBe(input);
  });
});

describe("content script — GET_SELECTION", () => {
  it("parses selected markup inertly and resolves relative image attachments", async () => {
    document.body.innerHTML = '<p>Hello <a href="/guide">guide</a><script>window.bad = true</script><img src="/clip.png" alt="clip"></p>';
    const range = document.createRange();
    range.selectNodeContents(document.querySelector("p")!);
    window.getSelection()?.addRange(range);

    const result = (await browserMock.runtime.onMessage.emitFirst({ type: "GET_SELECTION" })) as {
      markdown: string;
      images: string[];
    };

    expect(result.markdown).toContain("Hello");
    expect(result.markdown).not.toContain("window.bad");
    // A relative link is saved as the URL the page resolves it to, so it still works in Memos.
    expect(result.markdown).toContain(`[guide](${new URL("/guide", document.baseURI).href})`);
    expect(result.images).toEqual([new URL("/clip.png", document.baseURI).href]);
  });
});
