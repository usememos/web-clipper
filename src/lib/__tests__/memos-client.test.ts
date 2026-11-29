import { describe, expect, it, vi } from "vitest";
import type { InstanceError } from "@/lib/errors";
import {
  completeInstanceUrl,
  createAttachment,
  createMemo,
  getCurrentUser,
  getInstanceProfile,
  getSpace,
  isValidInstanceUrl,
  listRecentMemos,
  listSpaces,
  memoWebUrl,
  normalizeInstanceUrl,
} from "@/lib/memos-client";
import { isSupportedVersion, OPENAPI_SNAPSHOT_VERSIONS } from "@/lib/versions";
import { testCreds as creds, jsonResponse, testCreds } from "@/test/fixtures";

describe("getInstanceProfile", () => {
  it("returns the version string", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ version: "0.29.1" }));
    const profile = await getInstanceProfile(creds, { fetchImpl });
    expect(profile.version).toBe("0.29.1");
    expect(fetchImpl).toHaveBeenCalledWith("https://memos.example.com/api/instance/profile", expect.objectContaining({ method: "GET" }));
  });

  it("throws unauthorized on 401", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}, 401));
    await expect(getInstanceProfile(creds, { fetchImpl })).rejects.toMatchObject({ kind: "unauthorized" });
  });

  it("rejects a successful response without a version", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}));
    await expect(getInstanceProfile(creds, { fetchImpl })).rejects.toMatchObject({ kind: "bad-response" });
  });
});

describe("getCurrentUser", () => {
  it("validates the token and returns the authenticated resource name", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ user: { name: "users/steven" } }));
    await expect(getCurrentUser(creds, { fetchImpl })).resolves.toEqual({ name: "users/steven" });
    expect(fetchImpl).toHaveBeenCalledWith("https://memos.example.com/api/auth/me", expect.objectContaining({ method: "GET" }));
  });

  it("rejects a malformed auth response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}));
    await expect(getCurrentUser(creds, { fetchImpl })).rejects.toMatchObject({ kind: "bad-response" });
  });
});

describe("createMemo", () => {
  it("sends placement and Space visibility together", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ name: "memos/1" }));
    await createMemo(creds, { content: "hello", visibility: "SPACE", space: "spaces/team" }, { fetchImpl });
    expect(JSON.parse(fetchImpl.mock.calls[0]![1]!.body)).toEqual({ content: "hello", visibility: "SPACE", space: "spaces/team" });
  });
  it("POSTs content + visibility and returns the created memo", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ name: "memos/42", uid: "abc" }));
    const memo = await createMemo(creds, { content: "hello", visibility: "PRIVATE" }, { fetchImpl });
    expect(memo.name).toBe("memos/42");
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://memos.example.com/api/memos");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer tok123");
    expect(JSON.parse(init.body)).toEqual({ content: "hello", visibility: "PRIVATE" });
  });

  it("can associate pre-uploaded attachments in the memo creation request", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ name: "memos/42" }));
    await createMemo(creds, { content: "hello", visibility: "PRIVATE", attachments: [{ name: "attachments/9" }] }, { fetchImpl });

    const [, init] = fetchImpl.mock.calls[0]!;
    expect(JSON.parse(init.body)).toEqual({
      content: "hello",
      visibility: "PRIVATE",
      attachments: [{ name: "attachments/9" }],
    });
  });

  it("uses a client memo id for server-enforced retry identity without adding it to content", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ name: "memos/save-123" }));
    await createMemo(creds, { content: "hello", visibility: "PRIVATE", memoId: "save-123" }, { fetchImpl });

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://memos.example.com/api/memos?memoId=save-123");
    expect(JSON.parse(init.body)).toEqual({ content: "hello", visibility: "PRIVATE" });
  });

  it("throws unauthorized on 401", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}, 401));
    await expect(createMemo(creds, { content: "x", visibility: "PRIVATE" }, { fetchImpl })).rejects.toMatchObject({
      kind: "unauthorized",
    } satisfies Partial<InstanceError>);
  });

  it("throws mixed-content when https page calls http instance", async () => {
    const httpCreds = { instanceUrl: "http://memos.example.com", accessToken: "t" };
    await expect(createMemo(httpCreds, { content: "x", visibility: "PRIVATE" }, { pageProtocol: "https:" })).rejects.toMatchObject({
      kind: "mixed-content",
    });
  });

  it("classifies a timeout", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(Object.assign(new Error("t"), { name: "TimeoutError" }));
    await expect(createMemo(creds, { content: "x", visibility: "PRIVATE" }, { fetchImpl })).rejects.toMatchObject({ kind: "timeout" });
  });

  it("maps a non-ok status to bad-response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}, 500));
    await expect(createMemo(creds, { content: "x", visibility: "PRIVATE" }, { fetchImpl })).rejects.toMatchObject({ kind: "bad-response" });
  });

  it("reads a usage-limit refusal from the 429's ErrorInfo detail", async () => {
    const body = {
      code: 8,
      message: "quota exceeded",
      details: [
        {
          "@type": "type.googleapis.com/google.rpc.ErrorInfo",
          reason: "QUOTA_EXCEEDED",
          domain: "memos.api",
          metadata: { metric: "MEMO_CONTENT_BYTES", limit: "8192", usage: "24615" },
        },
        { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ subject: "users/steven", description: "…" }] },
      ],
    };
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(body, 429));
    await expect(createMemo(creds, { content: "x", visibility: "PRIVATE" }, { fetchImpl })).rejects.toMatchObject({
      kind: "quota-exceeded",
      status: 429,
      quota: { metric: "MEMO_CONTENT_BYTES", limit: 8192, usage: 24615 },
    });
  });

  it("drops quota metadata it cannot read instead of failing the whole refusal", async () => {
    const body = {
      details: [
        { "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "QUOTA_EXCEEDED", metadata: { metric: "LATER", limit: "lots" } },
      ],
    };
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(body, 429));
    await expect(createMemo(creds, { content: "x", visibility: "PRIVATE" }, { fetchImpl })).rejects.toMatchObject({
      kind: "quota-exceeded",
      quota: {},
    });
  });

  it("reads a rate limit's advertised delay from the 429's ErrorInfo detail", async () => {
    const body = {
      code: 8,
      message: "too many requests, try again later",
      details: [
        {
          "@type": "type.googleapis.com/google.rpc.ErrorInfo",
          reason: "RATE_LIMITED",
          domain: "memos.api",
          metadata: { scope: "write_user", retry_after_seconds: "17", limit: "120", window_seconds: "60", remaining: "0" },
        },
        { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "17s" },
      ],
    };
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(body, 429));
    await expect(createMemo(creds, { content: "x", visibility: "PRIVATE" }, { fetchImpl })).rejects.toMatchObject({
      kind: "rate-limited",
      retryAfterSeconds: 17,
    });
  });

  it("treats a bare 429 as a rate limit, reading Retry-After when it is in seconds", async () => {
    const withHeader = vi
      .fn()
      .mockResolvedValue(new Response("Too Many Requests", { status: 429, headers: { "retry-after": "5", "content-type": "text/plain" } }));
    await expect(createMemo(creds, { content: "x", visibility: "PRIVATE" }, { fetchImpl: withHeader })).rejects.toMatchObject({
      kind: "rate-limited",
      retryAfterSeconds: 5,
    });

    const withDate = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 429, headers: { "retry-after": "Wed, 21 Oct 2026 07:28:00 GMT" } }));
    const error = await createMemo(creds, { content: "x", visibility: "PRIVATE" }, { fetchImpl: withDate }).catch((e: InstanceError) => e);
    expect(error).toMatchObject({ kind: "rate-limited" });
    expect((error as { retryAfterSeconds?: number }).retryAfterSeconds).toBeUndefined();
  });

  it("rejects a 200 response without a memo identity", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}));
    await expect(createMemo(creds, { content: "x", visibility: "PRIVATE" }, { fetchImpl })).rejects.toMatchObject({
      kind: "bad-response",
    });
  });

  it("reports cors when the request fails but the probe reaches the server", async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch")) // main request
      .mockResolvedValueOnce(new Response(null)); // reachability probe
    await expect(createMemo(creds, { content: "x", visibility: "PRIVATE" }, { fetchImpl })).rejects.toMatchObject({ kind: "cors" });
  });

  it("reports unreachable when both the request and the probe fail", async () => {
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch")) // main request
      .mockRejectedValueOnce(new TypeError("Failed to fetch")); // reachability probe
    await expect(createMemo(creds, { content: "x", visibility: "PRIVATE" }, { fetchImpl })).rejects.toMatchObject({ kind: "unreachable" });
  });
});

describe("Spaces", () => {
  it("loads all pages and keeps Space icons", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ spaces: [{ name: "spaces/team", title: "Team", icon: { emoji: "💎" } }], nextPageToken: "next" }),
      )
      .mockResolvedValueOnce(jsonResponse({ spaces: [{ name: "spaces/work", title: "Work" }] }));
    await expect(listSpaces(creds, { fetchImpl })).resolves.toEqual([
      { name: "spaces/team", title: "Team", icon: { emoji: "💎" } },
      { name: "spaces/work", title: "Work" },
    ]);
    expect(fetchImpl.mock.calls[1]![0]).toContain("/spaces?pageSize=100&pageToken=next");
  });

  it("accepts the omitted empty protobuf list and rejects malformed pages", async () => {
    await expect(listSpaces(creds, { fetchImpl: vi.fn().mockResolvedValue(jsonResponse({})) })).resolves.toEqual([]);
    await expect(listSpaces(creds, { fetchImpl: vi.fn().mockResolvedValue(jsonResponse({ spaces: [{}] })) })).rejects.toMatchObject({
      kind: "bad-response",
    });
    await expect(
      listSpaces(creds, { fetchImpl: vi.fn().mockImplementation(async () => jsonResponse({ nextPageToken: "loop" })) }),
    ).rejects.toMatchObject({ kind: "bad-response" });
  });

  it.each([403, 404])("reports a missing or inaccessible Space (%s)", async (status) => {
    await expect(
      getSpace(creds, "spaces/team", { fetchImpl: vi.fn().mockImplementation(async () => jsonResponse({}, status)) }),
    ).rejects.toMatchObject({ kind: "space-unavailable", status });
  });

  it("attributes only a 404 on the memo POST to the Space; a 403 stays an auth problem", async () => {
    const input = { content: "hello", visibility: "SPACE" as const, space: "spaces/team" };
    await expect(
      createMemo(creds, input, { fetchImpl: vi.fn().mockImplementation(async () => jsonResponse({}, 404)) }),
    ).rejects.toMatchObject({ kind: "space-unavailable" });
    await expect(
      createMemo(creds, input, { fetchImpl: vi.fn().mockImplementation(async () => jsonResponse({}, 403)) }),
    ).rejects.toMatchObject({ kind: "unauthorized" });
    await expect(
      createMemo(
        creds,
        { content: "hello", visibility: "PRIVATE" },
        { fetchImpl: vi.fn().mockImplementation(async () => jsonResponse({}, 404)) },
      ),
    ).rejects.toMatchObject({ kind: "bad-response" });
  });
});

describe("listRecentMemos", () => {
  it("requests newest memos and validates reconciliation fields", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        memos: [
          {
            name: "memos/42",
            uid: "abc",
            creator: "users/steven",
            content: "hello",
            visibility: "PRIVATE",
            createTime: "2026-07-13T12:00:00Z",
          },
        ],
      }),
    );
    const memos = await listRecentMemos(creds, { creator: "users/steven" }, { fetchImpl });
    expect(memos).toHaveLength(1);
    expect(fetchImpl.mock.calls[0]![0]).toContain("/api/memos?pageSize=20&orderBy=create_time+desc");
    expect(fetchImpl.mock.calls[0]![0]).not.toContain("filter=");
  });

  it.each(["users/1", "users/steven"])("matches authenticated creator resource name %s locally", async (creator) => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        memos: [
          {
            name: "memos/other",
            creator: "users/other",
            content: "hello",
            visibility: "PUBLIC",
            createTime: "2026-07-13T12:00:01Z",
          },
          {
            name: "memos/mine",
            creator,
            content: "hello",
            visibility: "PRIVATE",
            createTime: "2026-07-13T12:00:00Z",
          },
        ],
      }),
    );

    await expect(listRecentMemos(creds, { creator }, { fetchImpl })).resolves.toEqual([
      expect.objectContaining({ name: "memos/mine", creator }),
    ]);
  });

  it("retains Space visibility and placement for reconciliation", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        memos: [
          {
            name: "memos/space",
            creator: "users/steven",
            content: "hello",
            visibility: "SPACE",
            space: "spaces/team",
            createTime: "2026-07-13T12:00:01Z",
          },
          {
            name: "memos/mine",
            creator: "users/steven",
            content: "hello",
            visibility: "PRIVATE",
            createTime: "2026-07-13T12:00:00Z",
          },
        ],
      }),
    );

    await expect(listRecentMemos(creds, { creator: "users/steven" }, { fetchImpl })).resolves.toEqual([
      expect.objectContaining({ name: "memos/space", visibility: "SPACE", space: "spaces/team" }),
      expect.objectContaining({ name: "memos/mine", visibility: "PRIVATE" }),
    ]);
  });

  it("asks for top-level memos only where the filter knows parent, and drops comments either way", async () => {
    const memo = { creator: "users/steven", content: "hello", visibility: "PRIVATE", createTime: "2026-11-28T12:00:00Z" };
    const fetchImpl = vi.fn().mockImplementation(async () =>
      jsonResponse({
        memos: [
          { ...memo, name: "memos/comment", parent: "memos/mine" },
          { ...memo, name: "memos/mine" },
        ],
      }),
    );

    await expect(listRecentMemos(creds, { creator: "users/steven", topLevelOnly: true }, { fetchImpl })).resolves.toEqual([
      expect.objectContaining({ name: "memos/mine" }),
    ]);
    expect(new URL(String(fetchImpl.mock.calls[0]![0])).searchParams.get("filter")).toBe("parent == null");

    await expect(listRecentMemos(creds, { creator: "users/steven" }, { fetchImpl })).resolves.toEqual([
      expect.objectContaining({ name: "memos/mine" }),
    ]);
    expect(String(fetchImpl.mock.calls[1]![0])).not.toContain("filter=");
  });

  it("rejects a malformed list response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ memos: [{}] }));
    await expect(listRecentMemos(creds, {}, { fetchImpl })).rejects.toMatchObject({ kind: "bad-response" });
  });

  it("rejects a memo whose visibility is missing", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({
        memos: [{ name: "memos/x", creator: "users/steven", content: "hello", createTime: "2026-07-13T12:00:00Z" }],
      }),
    );
    await expect(listRecentMemos(creds, {}, { fetchImpl })).rejects.toMatchObject({ kind: "bad-response" });
  });
});

describe("memoWebUrl", () => {
  it("uses uid when present", () => {
    expect(memoWebUrl("https://m.com/", { name: "memos/42", uid: "abc" })).toBe("https://m.com/memos/abc");
  });
  it("falls back to the id parsed from name", () => {
    expect(memoWebUrl("https://m.com", { name: "memos/42" })).toBe("https://m.com/memos/42");
  });
});

describe("completeInstanceUrl", () => {
  it("gives a bare host https, and this machine http", () => {
    expect(completeInstanceUrl(" memos.example.com ")).toBe("https://memos.example.com");
    expect(completeInstanceUrl("memos.example.com:5230/notes")).toBe("https://memos.example.com:5230/notes");
    expect(completeInstanceUrl("localhost:5230")).toBe("http://localhost:5230");
    expect(completeInstanceUrl("127.0.0.1:5230")).toBe("http://127.0.0.1:5230");
    expect(completeInstanceUrl("[::1]:5230")).toBe("http://[::1]:5230");
    // A host that only starts like this machine is still a remote host.
    expect(completeInstanceUrl("localhost.example.com")).toBe("https://localhost.example.com");
  });

  it("leaves a typed scheme and an empty value alone", () => {
    expect(completeInstanceUrl("http://memos.lan")).toBe("http://memos.lan");
    expect(completeInstanceUrl("HTTPS://memos.example.com")).toBe("HTTPS://memos.example.com");
    expect(completeInstanceUrl("ftp://memos.example.com")).toBe("ftp://memos.example.com");
    expect(completeInstanceUrl("   ")).toBe("");
  });
});

describe("normalizeInstanceUrl", () => {
  it("strips trailing slashes", () => {
    expect(normalizeInstanceUrl("https://m.com/")).toBe("https://m.com");
    expect(normalizeInstanceUrl("https://m.com")).toBe("https://m.com");
  });
});

describe("isValidInstanceUrl", () => {
  it("accepts complete http(s) instance addresses", () => {
    expect(isValidInstanceUrl("https://memos.example.com")).toBe(true);
    expect(isValidInstanceUrl("http://localhost:5230")).toBe(true);
  });

  it("rejects incomplete or credential-bearing addresses", () => {
    expect(isValidInstanceUrl("memos.example.com")).toBe(false);
    expect(isValidInstanceUrl("ftp://memos.example.com")).toBe(false);
    expect(isValidInstanceUrl("https://user:secret@memos.example.com")).toBe(false);
    expect(isValidInstanceUrl("https://memos.example.com?token=secret")).toBe(false);
  });
});

describe("attachments", () => {
  it("createAttachment POSTs filename/type/content and returns the name", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ name: "attachments/9" }));
    const att = await createAttachment(creds, { filename: "x.png", type: "image/png", content: "AAAA" }, { fetchImpl });
    expect(att.name).toBe("attachments/9");
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://memos.example.com/api/attachments");
    expect(JSON.parse(init.body)).toEqual({ filename: "x.png", type: "image/png", content: "AAAA" });
  });

  it("rejects a successful attachment response without a name", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}));
    await expect(createAttachment(creds, { filename: "x.png", type: "image/png", content: "AAAA" }, { fetchImpl })).rejects.toMatchObject({
      kind: "bad-response",
    });
  });
});

describe("API prefix detection", () => {
  // Each test uses its own instance URL: the detected prefix is remembered per instance for the module's lifetime.
  const instance = (host: string) => ({ ...testCreds, instanceUrl: `https://${host}.example.com` });

  it("falls back to /api/v1 on servers that predate the unversioned API, then goes straight there", async () => {
    const legacy = instance("legacy");
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) =>
      String(url).includes("/api/v1/") ? jsonResponse({ name: "memos/1" }) : jsonResponse({ message: "Not Found" }, 404),
    );

    await expect(createMemo(legacy, { content: "a", visibility: "PRIVATE" }, { fetchImpl })).resolves.toMatchObject({ name: "memos/1" });
    await createMemo(legacy, { content: "b", visibility: "PRIVATE" }, { fetchImpl });

    expect(fetchImpl.mock.calls.map(([url]) => String(url))).toEqual([
      "https://legacy.example.com/api/memos",
      "https://legacy.example.com/api/v1/memos",
      "https://legacy.example.com/api/v1/memos",
    ]);
  });

  it("treats the SPA's HTML fallback page as a missing route", async () => {
    const spa = instance("spa");
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) =>
      String(url).includes("/api/v1/")
        ? jsonResponse({ version: "0.26.0" })
        : new Response("<!doctype html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
    );

    await expect(getInstanceProfile(spa, { fetchImpl })).resolves.toEqual({ version: "0.26.0" });
    expect(fetchImpl).toHaveBeenLastCalledWith("https://spa.example.com/api/v1/instance/profile", expect.anything());
  });

  it("switches back to /api when an upgraded server answers /api/v1 with 410 Gone", async () => {
    const upgraded = instance("upgraded");
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) =>
      String(url).includes("/api/v1/") ? jsonResponse({ user: { name: "users/1" } }) : jsonResponse({}, 404),
    );
    await getCurrentUser(upgraded, { fetchImpl }); // learns /api/v1

    fetchImpl.mockClear();
    fetchImpl.mockImplementation(async (url: RequestInfo | URL) =>
      String(url).includes("/api/v1/") ? jsonResponse({ code: 12 }, 410) : jsonResponse({ name: "attachments/2" }),
    );
    await expect(createAttachment(upgraded, { filename: "x.png", type: "image/png", content: "AAAA" }, { fetchImpl })).resolves.toEqual({
      name: "attachments/2",
    });
    expect(fetchImpl.mock.calls.map(([url]) => String(url))).toEqual([
      "https://upgraded.example.com/api/v1/attachments",
      "https://upgraded.example.com/api/attachments",
    ]);
  });

  it("retries only once when the route is missing under both prefixes", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}, 404));
    await expect(getCurrentUser(instance("nowhere"), { fetchImpl })).rejects.toMatchObject({ kind: "bad-response" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("does not retry other failures under the legacy prefix", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({}, 401));
    await expect(getCurrentUser(instance("denied"), { fetchImpl })).rejects.toMatchObject({ kind: "unauthorized" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("published OpenAPI compatibility", () => {
  // The 0.x snapshots predate the unversioned API, so those servers answer only under /api/v1;
  // calendar releases answer only under /api (and /api/v1 with 410 Gone, as 26.10 and 26.11 do).
  it.each(OPENAPI_SNAPSHOT_VERSIONS)("uses the shared %s contract for every required capability", async (version) => {
    const creds = { ...testCreds, instanceUrl: `https://memos-${version}.example.com` };
    const prefix = version.startsWith("0.") ? "/api/v1" : "/api";
    const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const value = String(url);
      if (prefix === "/api" && value.includes("/api/v1/")) return jsonResponse({ code: 12, message: "Unimplemented" }, 410);
      if (value.endsWith(`${prefix}/instance/profile`)) return jsonResponse({ version });
      if (value.endsWith(`${prefix}/auth/me`)) return jsonResponse({ user: { name: "users/steven" } });
      if (value.endsWith(`${prefix}/attachments`)) return jsonResponse({ name: "attachments/9" });
      if (value.includes(`${prefix}/memos?`) && init?.method === "GET") {
        return jsonResponse({
          memos: [
            {
              name: "memos/save-123",
              creator: "users/steven",
              content: "hello",
              visibility: "PRIVATE",
              createTime: "2026-07-13T12:00:00Z",
            },
          ],
        });
      }
      if (value.endsWith(`${prefix}/memos?memoId=save-123`)) return jsonResponse({ name: "memos/save-123" });
      return jsonResponse({}, 404);
    });

    expect(isSupportedVersion(version)).toBe(true);
    await expect(getInstanceProfile(creds, { fetchImpl })).resolves.toEqual({ version });
    await expect(getCurrentUser(creds, { fetchImpl })).resolves.toEqual({ name: "users/steven" });
    await expect(createAttachment(creds, { filename: "page.png", type: "image/png", content: "AAAA" }, { fetchImpl })).resolves.toEqual({
      name: "attachments/9",
    });
    await expect(
      createMemo(
        creds,
        {
          content: "hello",
          visibility: "PRIVATE",
          memoId: "save-123",
          attachments: [{ name: "attachments/9" }],
        },
        { fetchImpl },
      ),
    ).resolves.toEqual({ name: "memos/save-123", uid: undefined });
    await expect(listRecentMemos(creds, { creator: "users/steven" }, { fetchImpl })).resolves.toHaveLength(1);
  });
});
