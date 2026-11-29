import { createRoot } from "react-dom/client";
import { quote, records, sourceTitle, sourceUrl } from "./fixtures";
import "../../src/index.css";

// This entry point runs only in Vite's local preview. No tokens, account, or
// network are needed; the production components receive deterministic samples.
const storage: Record<string, unknown> = { localePreferenceV1: "en" };
const view = new URLSearchParams(location.search).get("view");
const popupStateParam = new URLSearchParams(location.search).get("state");
// The options view starts connected; its disconnect and direct-connect actions flip this sample state.
const sampleConnection = {
  source: "direct",
  instanceUrl: "https://memos.example",
  version: "26.10.0",
  displayName: "Alex Morgan",
  status: "ready",
  verificationError: null,
  isUsingCachedVersion: false,
};
const noConnection = { ...sampleConnection, source: null, instanceUrl: null, version: null, displayName: null, status: "disconnected" };
// `?connect=<error kind>` is a first run whose direct connection fails that way (unsupported-version,
// unauthorized, unreachable, cors, timeout, bad-response, storage-error).
const connectFailure = new URLSearchParams(location.search).get("connect");
const accountState = new URLSearchParams(location.search).get("account");
let connection: typeof sampleConnection | typeof noConnection = connectFailure ? noConnection : sampleConnection;
const event = { addListener() {}, removeListener() {}, hasListener: () => false };
const api = {
  runtime: {
    id: "store-artwork",
    getURL: (path: string) => new URL(path, window.location.origin).href,
    onMessage: event,
    async openOptionsPage() {},
    async sendMessage(message: { type: string }) {
      switch (message.type) {
        case "GET_POPUP_STATE": {
          // `?state=` shows the popup's other states: signed-out, disconnected, unsupported, or
          // `error` for a save that the server refuses.
          if (popupStateParam === "signed-out") return { status: "signed-out", source: null, updatedAt: 1 };
          const signedIn = {
            source: "direct",
            identity: { userId: "sample-alex", displayName: "Alex Morgan", memosUserName: "users/alex" },
            template: null,
            updatedAt: 1,
          };
          if (popupStateParam === "disconnected") return { ...signedIn, status: "disconnected" };
          if (popupStateParam === "unsupported")
            return { ...signedIn, status: "unsupported", instanceUrl: "https://memos.example", version: "0.24.0" };
          return { ...signedIn, status: "ready", instanceUrl: "https://memos.example", version: "26.10.0" };
        }
        case "GET_CLIP_STATUS":
          return null;
        case "LIST_SPACES":
          return {
            ok: true,
            spaces: [
              { name: "spaces/reading", title: "Reading" },
              { name: "spaces/work", title: "Work" },
            ],
          };
        case "LIST_CLIP_RECORDS":
          return records;
        case "GET_AUTH_USER":
          return accountState ? { id: "sample-alex", displayName: "Alex Morgan" } : null;
        case "GET_CONNECTION_STATE":
          // `?account=<status>` is a signed-in usememos.com account whose saved destination is in
          // that state (unsupported, invalid, error), with nothing connected yet.
          if (accountState)
            return {
              ...noConnection,
              source: "usememos",
              instanceUrl: "https://memos.example",
              version: accountState === "unsupported" ? "0.24.0" : null,
              status: accountState,
              verificationError: accountState === "error" ? "unreachable" : null,
            };
          return connection;
        case "CONNECT_DIRECT":
          if (connectFailure) {
            await new Promise((resolve) => setTimeout(resolve, 600));
            return { ok: false, errorKind: connectFailure, ...(connectFailure === "unsupported-version" ? { version: "0.24.0" } : {}) };
          }
          connection = sampleConnection;
          return { ok: true, state: connection };
        case "DISCONNECT_CONNECTION":
          connection = noConnection;
          return null;
        case "SAVE_MEMO":
          if (popupStateParam === "error") return { ok: false, errorKind: "unreachable" };
          return { ok: true, webUrl: "https://memos.example/memos/sample-0" };
        default:
          return null;
      }
    },
  },
  storage: {
    local: {
      async get(keys: string | string[]) {
        return Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter((key) => key in storage).map((key) => [key, storage[key]]));
      },
      async set(items: Record<string, unknown>) {
        Object.assign(storage, items);
      },
      async remove(keys: string | string[]) {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete storage[key];
      },
    },
    onChanged: event,
  },
  tabs: {
    async query() {
      return [{ id: 1, title: sourceTitle, url: sourceUrl }];
    },
    async create() {},
    async sendMessage() {},
  },
  scripting: {
    async executeScript() {
      return [
        {
          result: {
            title: sourceTitle,
            url: sourceUrl,
            description: "A few notes on making space for your own thoughts.",
            selectionHtml: `<p>${quote}</p>`,
            images: [],
          },
        },
      ];
    },
  },
  i18n: {
    getUILanguage: () => "en",
    getMessage(key: string) {
      if (key === "@@ui_locale") return "en";
      if (key === "@@bidi_dir") return "ltr";
      return "";
    },
  },
};
Object.assign(globalThis, { browser: api, chrome: api });
const { initializeLocalePreference } = await import("../../src/lib/i18n");
await initializeLocalePreference();
const root = createRoot(document.getElementById("root")!);
if (view === "history") {
  const { ClipHistory } = await import("../../src/history/ClipHistory");
  root.render(<ClipHistory />);
} else if (view === "options") {
  const [{ Options }, { AuthProvider }] = await Promise.all([import("../../src/options/Options"), import("../../src/auth/auth-provider")]);
  root.render(
    <AuthProvider>
      <Options />
    </AuthProvider>,
  );
} else {
  const { App } = await import("../../src/popup/App");
  root.render(<App />);
}
