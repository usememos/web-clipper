import { AlertDialog, Badge, Button, buttonClasses, Field, Input, Link, Select, Separator, Spinner, Tooltip } from "@usememos/ui";
import {
  ArrowLeftIcon,
  CheckIcon,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  HistoryIcon,
  KeyRoundIcon,
  LanguagesIcon,
  LogInIcon,
  RefreshCwIcon,
  ServerIcon,
} from "lucide-react";
import { Fragment, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import browser from "webextension-polyfill";
import { openSignIn } from "@/auth/actions";
import { useAuth } from "@/auth/auth-provider";
import { AppBrand } from "@/components/app-brand";
import { Delayed } from "@/components/delayed";
import { InlineStatus } from "@/components/inline-status";
import { UserBadge } from "@/components/user-badge";
import { WEB_APP_URL } from "@/config/env";
import { useClipTemplate } from "@/hooks/use-clip-template";
import { useMemosConnection } from "@/hooks/use-memos-connection";
import { describeSaveError, type SaveErrorKind } from "@/lib/errors";
import {
  getLocalePreference,
  LOCALE_AUTONYMS,
  type LocalePreference,
  localizeDocument,
  SUPPORTED_LOCALES,
  t,
  updateLocalePreference,
} from "@/lib/i18n";
import { completeInstanceUrl, isValidInstanceUrl, normalizeInstanceUrl, requiresInsecureHttpConfirmation } from "@/lib/memos-client";
import type { ConnectionActionResult } from "@/lib/messages";
import { sendBackgroundRequest } from "@/lib/runtime-client";
import { DEFAULT_TEMPLATE } from "@/lib/template";
import { ErrorNotice, HttpConnectionWarning, StepRow } from "./connection-controls";
import { TemplateEditor } from "./template-editor";

const SETUP_PENDING_KEY = "memosConnectionSetupStartedAt";
const SETUP_PENDING_TTL_MS = 15 * 60_000;

export const MEMOS_SETUP_URL = (() => {
  const url = new URL("/settings/connections", WEB_APP_URL);
  url.searchParams.set("source", "web-clipper");
  return url.toString();
})();

type SetupView = "choice" | "usememos" | "direct";

// A ghost button's label starts inside its padding; pulling the box out by one step lines the
// arrow up with the text column under it.
const BACK_BUTTON_CLASS = "-ms-1";

function safeHost(instanceUrl?: string | null): string {
  if (!instanceUrl) return "";
  try {
    return new URL(instanceUrl).host;
  } catch {
    return "";
  }
}

function readPendingSetup(): boolean {
  try {
    const startedAt = Number(sessionStorage.getItem(SETUP_PENDING_KEY));
    const active = Number.isFinite(startedAt) && startedAt > Date.now() - SETUP_PENDING_TTL_MS && startedAt <= Date.now();
    if (!active) sessionStorage.removeItem(SETUP_PENDING_KEY);
    return active;
  } catch {
    return false;
  }
}

function writePendingSetup(started: boolean): void {
  try {
    if (started) sessionStorage.setItem(SETUP_PENDING_KEY, String(Date.now()));
    else sessionStorage.removeItem(SETUP_PENDING_KEY);
  } catch {
    // Return detection is best-effort; Check again remains available.
  }
}

function OptionsHeader({
  sub,
  locale,
  onLocaleChange,
}: {
  sub: string;
  locale: LocalePreference;
  onLocaleChange: (locale: LocalePreference) => void;
}) {
  const localeItems: Record<LocalePreference, string> = { ...LOCALE_AUTONYMS, browser: t("localeBrowserDefault") };
  return (
    <div className="mb-8 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
      <AppBrand size="md" sub={sub} />
      <div className="flex items-center gap-1">
        <a href={browser.runtime.getURL("src/options/index.html?view=history")} className={buttonClasses({ variant: "ghost", size: "sm" })}>
          <HistoryIcon />
          {t("historyTitle")}
        </a>
        <Select.Root
          size="sm"
          items={localeItems}
          value={locale}
          onValueChange={(value) => {
            if (value) onLocaleChange(value as LocalePreference);
          }}
        >
          <Select.Trigger aria-label={t("optionsLanguage")} className="max-w-48">
            <LanguagesIcon aria-hidden="true" className="mu-icon text-mu-text-secondary" />
            <Select.Value className="truncate" />
          </Select.Trigger>
          <Select.Popup align="end">
            <Select.Item value="browser">{t("localeBrowserDefault")}</Select.Item>
            {SUPPORTED_LOCALES.map((supportedLocale) => (
              <Select.Item key={supportedLocale} value={supportedLocale}>
                {LOCALE_AUTONYMS[supportedLocale]}
              </Select.Item>
            ))}
          </Select.Popup>
        </Select.Root>
      </div>
    </div>
  );
}

function LocalTemplateStep({ enabled }: { enabled: boolean }) {
  const clipTemplate = useClipTemplate();
  return (
    <StepRow n={2} state={enabled ? "active" : "locked"} title={t("optionsClipTemplate")} last>
      {!enabled ? (
        <p className="mu-body text-mu-text-secondary">{t("optionsTemplateLocked")}</p>
      ) : clipTemplate.isLoaded ? (
        <div className="space-y-5">
          <p className="mu-body text-mu-text-secondary">{t("optionsTemplateDescription")}</p>
          <TemplateEditor
            initial={clipTemplate.template ?? DEFAULT_TEMPLATE}
            onSave={clipTemplate.saveTemplate}
            storageError={clipTemplate.error}
          />
        </div>
      ) : (
        <div className="mu-body flex items-center gap-2 text-mu-text-secondary" aria-live="polite" aria-busy="true">
          <Delayed>
            <Spinner label={t("commonLoading")} />
            {t("optionsLoadingTemplate")}
          </Delayed>
        </div>
      )}
    </StepRow>
  );
}

/** One way to connect: an icon, a title, what it means, and the button that starts it. */
function MethodOption({
  icon,
  title,
  badge,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  badge?: ReactNode;
  description: string;
  action: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-mu-lg bg-mu-well text-mu-text-secondary">{icon}</span>
      <div className="min-w-0 flex-1 space-y-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="mu-label">{title}</p>
            {badge}
          </div>
          <p className="mu-body mt-1 text-mu-text-secondary">{description}</p>
        </div>
        {action}
      </div>
    </div>
  );
}

function MethodChoice({
  busy,
  onUseMemos,
  onDirect,
  onKeep,
}: {
  busy: boolean;
  onUseMemos: () => void;
  onDirect: () => void;
  /** Set while a working connection exists: the way out of "Change connection" without changing it. */
  onKeep?: () => void;
}) {
  return (
    <div className="space-y-5">
      {onKeep ? (
        <Button variant="ghost" size="sm" className={BACK_BUTTON_CLASS} icon={<ArrowLeftIcon />} disabled={busy} onClick={onKeep}>
          {t("optionsKeepConnection")}
        </Button>
      ) : null}
      <MethodOption
        icon={<ServerIcon className="mu-icon-md" />}
        title={t("optionsDirectConnection")}
        badge={<Badge>{t("commonRecommended")}</Badge>}
        description={t("optionsDirectDescription")}
        action={
          <Button variant="primary" disabled={busy} onClick={onDirect}>
            {t("optionsConnectDirectly")}
          </Button>
        }
      />
      <Separator />
      <MethodOption
        icon={<LogInIcon className="mu-icon-md" />}
        title={t("optionsSignInTitle")}
        description={t("optionsAccountConnectionDescription")}
        action={
          <Button loading={busy} onClick={onUseMemos}>
            {t("optionsContinueUseMemos")}
          </Button>
        }
      />
    </div>
  );
}

/** The field a refused connection points at. An old or unreachable server is no field's fault. */
function fieldAtFault(kind: SaveErrorKind): "url" | "token" | null {
  if (kind === "unauthorized") return "token";
  if (kind === "invalid-url" || kind === "bad-response" || kind === "cors") return "url";
  return null;
}

/** Failures where opening the address in a tab shows whether the instance answers at all. */
const WORTH_OPENING: readonly SaveErrorKind[] = ["unreachable", "timeout", "cors"];

/** Failures that the same address and token can get past: a passing fault, or an instance that is upgraded meanwhile. */
function worthRetrying(kind: SaveErrorKind): boolean {
  return kind === "unsupported-version" || describeSaveError(kind).primaryAction === "retry";
}

/**
 * A refused direct connection, with the fix as a control where the words are read: check the
 * same details again, see whether the address answers, or go and create a token.
 */
function DirectFailure({
  failure,
  instanceUrl,
  tokenSettingsUrl,
  retrying,
  onRetry,
}: {
  failure: Extract<ConnectionActionResult, { ok: false }>;
  instanceUrl: string;
  tokenSettingsUrl: string | null;
  retrying: boolean;
  onRetry: () => void;
}) {
  const kind = failure.errorKind;
  const tokenRejected = kind === "unauthorized";
  const externalLink = (href: string, label: string) => (
    <a className={buttonClasses({ size: "sm" })} href={href} target="_blank" rel="noreferrer">
      {label}
      <ExternalLinkIcon aria-hidden="true" />
    </a>
  );
  const actions = [
    worthRetrying(kind) ? (
      <Button key="retry" size="sm" icon={<RefreshCwIcon />} loading={retrying} loadingLabel={t("commonChecking")} onClick={onRetry}>
        {t("optionsCheckAgain")}
      </Button>
    ) : null,
    WORTH_OPENING.includes(kind) ? <Fragment key="open">{externalLink(instanceUrl, t("popupOpenInstance"))}</Fragment> : null,
    tokenRejected && tokenSettingsUrl ? <Fragment key="token">{externalLink(tokenSettingsUrl, t("optionsCreateToken"))}</Fragment> : null,
  ].filter(Boolean);
  return (
    <ErrorNotice
      kind={kind}
      version={failure.version}
      source="direct"
      // The form has already marked and selected the token field, so "replace it in settings" is done for the reader.
      {...(tokenRejected ? { fixes: [t("errorUnauthorizedDirectFixCreate")] } : {})}
      {...(actions.length ? { action: actions } : {})}
    />
  );
}

function DirectSetup({ initialUrl, onBack, onConnected }: { initialUrl?: string | null; onBack: () => void; onConnected: () => void }) {
  const [instanceUrl, setInstanceUrl] = useState(initialUrl ?? "");
  const [accessToken, setAccessToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connectionError, setConnectionError] = useState<Extract<ConnectionActionResult, { ok: false }> | null>(null);
  const [fieldError, setFieldError] = useState<"url" | "token" | null>(null);
  const [confirmHttp, setConfirmHttp] = useState(false);
  const urlInput = useRef<HTMLInputElement>(null);
  const tokenInput = useRef<HTMLInputElement>(null);
  const result = useRef<HTMLDivElement>(null);

  // A bare host such as memos.example.com is a complete answer to "where is your Memos?".
  const normalizedUrl = normalizeInstanceUrl(completeInstanceUrl(instanceUrl));
  const validUrl = isValidInstanceUrl(normalizedUrl);
  const tokenSettingsUrl = validUrl ? `${normalizedUrl}/setting#access-token` : null;
  const refusedField = connectionError ? fieldAtFault(connectionError.errorKind) : null;

  useEffect(() => {
    // With a fine pointer a keyboard is at hand; on touch, focus would raise the on-screen keyboard unasked.
    if (!window.matchMedia?.("(pointer: fine)").matches) return;
    (initialUrl ? tokenInput : urlInput).current?.focus();
  }, [initialUrl]);

  const showingResult = connectionError !== null || confirmHttp;
  useEffect(() => {
    // The outcome appears under the button that asked for it; in a short window it is brought into view.
    if (showingResult) result.current?.scrollIntoView?.({ block: "nearest" });
  }, [showingResult]);

  const connect = async (allowInsecureHttp = false) => {
    setFieldError(null);
    // The error sits under its field, and the caret goes to the field that needs the fix.
    if (!validUrl) {
      setConnectionError(null);
      setFieldError("url");
      urlInput.current?.focus();
      return;
    }
    if (!accessToken.trim()) {
      setConnectionError(null);
      setFieldError("token");
      tokenInput.current?.focus();
      return;
    }
    if (requiresInsecureHttpConfirmation(normalizedUrl) && !allowInsecureHttp) {
      setConnectionError(null);
      setConfirmHttp(true);
      return;
    }

    setConfirmHttp(false);
    // The field shows the address that is tested, so a completed host is no surprise later.
    setInstanceUrl(normalizedUrl);
    setBusy(true);
    const outcome = await sendBackgroundRequest({
      type: "CONNECT_DIRECT",
      instanceUrl: normalizedUrl,
      accessToken,
      ...(allowInsecureHttp ? { allowInsecureHttp: true } : {}),
    }).catch(() => ({ ok: false as const, errorKind: "extension-error" as const }));
    setBusy(false);
    // An earlier failure stays on screen while it is tried again, and is replaced only by the new outcome.
    if (!outcome.ok) {
      setConnectionError(outcome);
      // A refused value keeps its field marked and takes the caret; a rejected token is selected, ready to replace.
      const field = fieldAtFault(outcome.errorKind);
      if (field === "url") urlInput.current?.focus();
      if (field === "token") {
        tokenInput.current?.focus();
        tokenInput.current?.select();
      }
      return;
    }
    setConnectionError(null);
    setAccessToken("");
    onConnected();
  };

  return (
    // A native form, so Enter in either field submits. noValidate: the checks and their words are ours.
    <form
      className="space-y-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) void connect(false);
      }}
    >
      <Button variant="ghost" size="sm" className={BACK_BUTTON_CLASS} icon={<ArrowLeftIcon />} disabled={busy} onClick={onBack}>
        {t("optionsBackToMethods")}
      </Button>
      <div>
        <p className="mu-label">{t("optionsConnectDirectly")}</p>
        <p className="mu-body mt-1 text-mu-text-secondary">{t("optionsDirectSetupDescription")}</p>
      </div>
      <Field.Root invalid={fieldError === "url" || refusedField === "url"}>
        <Field.Label>{t("optionsInstanceUrl")}</Field.Label>
        <Input
          id="instance-url"
          ref={urlInput}
          // Text with a URL keyboard, not type="url": a bare host is accepted here, and the
          // browser's own URL check would mark it invalid.
          type="text"
          inputMode="url"
          autoComplete="url"
          autoCapitalize="none"
          spellCheck={false}
          value={instanceUrl}
          onChange={(event) => {
            setInstanceUrl(event.target.value);
            setFieldError(null);
            setConnectionError(null);
          }}
          placeholder="https://memos.example.com"
          readOnly={busy}
        />
        {/* `match` shows the error unconditionally, so each one is rendered only for its own field. */}
        {fieldError === "url" ? <Field.Error match>{t("optionsInvalidUrlField")}</Field.Error> : null}
      </Field.Root>
      <Field.Root invalid={fieldError === "token" || refusedField === "token"}>
        <div className="flex items-center justify-between gap-3">
          <Field.Label>{t("optionsAccessToken")}</Field.Label>
          {tokenSettingsUrl ? (
            <Link href={tokenSettingsUrl} external muted className="mu-caption">
              {t("optionsCreateToken")}
            </Link>
          ) : (
            <span className="mu-caption text-mu-text-secondary">{t("optionsEnterUrlForTokenSettings")}</span>
          )}
        </div>
        <Input
          id="access-token"
          ref={tokenInput}
          type={showToken ? "text" : "password"}
          autoComplete="off"
          spellCheck={false}
          value={accessToken}
          onChange={(event) => {
            setAccessToken(event.target.value);
            setFieldError(null);
            setConnectionError(null);
          }}
          className="font-mu-mono"
          readOnly={busy}
          suffix={
            <Tooltip.Root>
              <Tooltip.Trigger
                render={
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={showToken ? <EyeOffIcon /> : <EyeIcon />}
                    onClick={() => setShowToken((value) => !value)}
                    disabled={busy}
                    aria-label={showToken ? t("optionsHideAccessToken") : t("optionsShowAccessToken")}
                    aria-pressed={showToken}
                  />
                }
              />
              <Tooltip.Popup role="tooltip">{showToken ? t("optionsHideAccessToken") : t("optionsShowAccessToken")}</Tooltip.Popup>
            </Tooltip.Root>
          }
        />
        <Field.Description>{t("optionsTokenAdvice")}</Field.Description>
        {fieldError === "token" ? <Field.Error match>{t("optionsMissingTokenField")}</Field.Error> : null}
      </Field.Root>
      <Button type="submit" variant="primary" icon={<KeyRoundIcon />} loading={busy} loadingLabel={t("optionsTestingConnection")}>
        {t("optionsTestAndSave")}
      </Button>
      <span className="sr-only" aria-live="polite">
        {busy ? t("optionsTestingDirectConnection") : ""}
      </span>
      {/* The outcome sits under the button, so the button stays where it was pressed. */}
      {showingResult ? (
        <div ref={result} className="space-y-3">
          {confirmHttp ? (
            <InlineStatus
              tone="warning"
              role="alert"
              title={t("optionsUnencryptedTitle")}
              action={
                <>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmHttp(false)}>
                    {t("commonCancel")}
                  </Button>
                  <Button size="sm" onClick={() => void connect(true)}>
                    {t("optionsContinueHttp")}
                  </Button>
                </>
              }
            >
              {t("optionsUnencryptedBody")}
            </InlineStatus>
          ) : null}
          {connectionError ? (
            <DirectFailure
              failure={connectionError}
              instanceUrl={normalizedUrl}
              tokenSettingsUrl={tokenSettingsUrl}
              retrying={busy}
              onRetry={() => void connect(false)}
            />
          ) : null}
        </div>
      ) : null}
    </form>
  );
}

function UseMemosSetup({ replacing, onBack, onConnected }: { replacing: boolean; onBack: () => void; onConnected: () => void }) {
  const { error: authError, isLoaded, isSignedIn, reload, user } = useAuth();
  const candidate = useMemosConnection("usememos");
  const [signInErrorKey, setSignInErrorKey] = useState<"optionsRefreshConnectionError" | "optionsSignInError" | null>(null);
  const [activationError, setActivationError] = useState<Extract<ConnectionActionResult, { ok: false }> | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingSetup, setPendingSetup] = useState(readPendingSetup);
  const [setupReturnedWithoutConnection, setSetupReturnedWithoutConnection] = useState(false);

  const activate = useCallback(async () => {
    setActivationError(null);
    setBusy(true);
    const result = await sendBackgroundRequest({ type: "ACTIVATE_USEMEMOS_CONNECTION" }).catch(() => ({
      ok: false as const,
      errorKind: "extension-error" as const,
    }));
    setBusy(false);
    if (result.ok) {
      writePendingSetup(false);
      setPendingSetup(false);
      onConnected();
    } else {
      setActivationError(result);
    }
    return result;
  }, [onConnected]);

  const refresh = useCallback(
    async (fromReturn = false) => {
      if (busy) return;
      setBusy(true);
      setActivationError(null);
      setSetupReturnedWithoutConnection(false);
      try {
        const nextUser = await reload();
        const state = nextUser ? await candidate.reverify() : null;
        if (state?.status === "ready") {
          await activate();
          return;
        }
        if (fromReturn && nextUser) {
          writePendingSetup(false);
          setPendingSetup(false);
          setSetupReturnedWithoutConnection(true);
        }
      } catch {
        setSignInErrorKey("optionsRefreshConnectionError");
      } finally {
        setBusy(false);
      }
    },
    [activate, busy, candidate, reload],
  );

  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== "hidden" && pendingSetup && isSignedIn) void refresh(true);
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [isSignedIn, pendingSetup, refresh]);

  const instanceAtFault =
    candidate.status === "unsupported" ||
    (candidate.status === "error" && candidate.verificationError != null && worthRetrying(candidate.verificationError));

  const signIn = async () => {
    setSignInErrorKey(null);
    try {
      await openSignIn();
      await refresh(false);
    } catch {
      setSignInErrorKey("optionsSignInError");
    }
  };

  // The action the failure calls for comes first and is the primary one.
  const checkAgain = (
    <Button
      variant={instanceAtFault ? "primary" : "ghost"}
      icon={<RefreshCwIcon />}
      loading={busy || candidate.isChecking}
      loadingLabel={t("commonChecking")}
      onClick={() => void refresh(false)}
    >
      {t("optionsCheckAgain")}
    </Button>
  );

  return (
    <div className="space-y-5">
      <Button variant="ghost" size="sm" className={BACK_BUTTON_CLASS} icon={<ArrowLeftIcon />} onClick={onBack}>
        {t("optionsBackToMethods")}
      </Button>
      <div>
        <p className="mu-label">{t("optionsSignInTitle")}</p>
        <p className="mu-body mt-1 text-mu-text-secondary">{t("optionsUseMemosSetupDescription")}</p>
      </div>
      {!isLoaded ? (
        <div className="mu-body flex items-center gap-2 text-mu-text-secondary" aria-busy="true">
          <Delayed>
            <Spinner label={t("commonLoading")} />
            {t("optionsCheckingAccount")}
          </Delayed>
        </div>
      ) : !isSignedIn ? (
        <Button variant="primary" icon={<LogInIcon />} loading={busy} onClick={() => void signIn()}>
          {t("optionsSignInTitle")}
        </Button>
      ) : (
        <div className="space-y-3">
          <UserBadge compact />
          {candidate.status === "ready" ? (
            <div className="space-y-3">
              <div className="mu-body flex flex-wrap items-center gap-2">
                <span className="text-fact text-mu-text">
                  {safeHost(candidate.instanceUrl)} · {candidate.version}
                </span>
                <Badge tone="success" icon={<CheckIcon />}>
                  {t("optionsSupported")}
                </Badge>
              </div>
              <Button variant="primary" loading={busy} onClick={() => void activate()}>
                {replacing ? t("optionsUseThisConnection") : t("optionsFinishSetup")}
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {candidate.status === "invalid" ? <InlineStatus tone="danger">{t("optionsSavedConnectionIncomplete")}</InlineStatus> : null}
              {candidate.status === "unsupported" ? (
                <ErrorNotice kind="unsupported-version" version={candidate.version} source="usememos" />
              ) : null}
              {candidate.status === "error" && candidate.verificationError ? (
                <ErrorNotice kind={candidate.verificationError} source="usememos" />
              ) : null}
              {setupReturnedWithoutConnection ? <InlineStatus tone="danger">{t("optionsNoConnectionFound")}</InlineStatus> : null}
              {/* When the saved destination itself is fine and the instance is the fault (too old, or not
                  answering), the next step is to check again here, not to redo the connection there. */}
              {instanceAtFault ? null : <p className="mu-body text-mu-text-secondary">{t("optionsRepairDestination")}</p>}
              <div className="flex flex-wrap gap-2">
                {instanceAtFault ? checkAgain : null}
                <a
                  className={buttonClasses({ variant: instanceAtFault ? "ghost" : "primary" })}
                  href={MEMOS_SETUP_URL}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => {
                    writePendingSetup(true);
                    setPendingSetup(true);
                  }}
                >
                  {pendingSetup ? t("optionsWaitingForConnection") : t("optionsConnectOnUseMemos")}
                  <ExternalLinkIcon aria-hidden="true" />
                </a>
                {instanceAtFault ? null : checkAgain}
              </div>
            </div>
          )}
        </div>
      )}
      {authError || signInErrorKey ? <InlineStatus tone="danger">{signInErrorKey ? t(signInErrorKey) : authError}</InlineStatus> : null}
      {activationError ? <ErrorNotice kind={activationError.errorKind} version={activationError.version} source="usememos" /> : null}
      {user && replacing ? <p className="mu-caption text-mu-text-secondary">{t("optionsCurrentConnectionActive")}</p> : null}
    </div>
  );
}

type ActiveConnection = ReturnType<typeof useMemosConnection>;

function ConnectedSummary({
  connection,
  onChange,
  onDisconnect,
}: {
  connection: ActiveConnection;
  onChange: () => void;
  onDisconnect: () => void;
}) {
  const { isSignedIn } = useAuth();
  const host = safeHost(connection.instanceUrl);
  const insecureHttp = connection.instanceUrl?.startsWith("http://") ?? false;
  return (
    <div className="space-y-3">
      {/* The facts of one connection read as one block: a step closer to each other than to the actions. */}
      <div className="space-y-1">
        <div className="mu-body flex flex-wrap items-center gap-2 text-mu-text-secondary">
          <span className="inline-flex items-center gap-1 text-fact text-mu-text">
            {connection.instanceUrl ? (
              <Link href={connection.instanceUrl} external muted className="text-mu-text">
                {host}
              </Link>
            ) : (
              <span>{host}</span>
            )}
            <span aria-hidden="true">·</span>
            <span>{connection.version}</span>
          </span>
          {connection.verificationError ? <Badge tone="outline">{t("optionsLastVerified")}</Badge> : null}
          <Badge tone="outline">{connection.source === "direct" ? t("commonDirect") : "usememos.com"}</Badge>
        </div>
        {connection.source === "usememos" && isSignedIn ? (
          <UserBadge compact />
        ) : connection.displayName ? (
          <p className="mu-body text-mu-text-secondary">{t("optionsConnectedAs", connection.displayName)}</p>
        ) : null}
        {connection.source === "direct" ? <p className="mu-body text-mu-text-secondary">{t("optionsTokenSaved")}</p> : null}
      </div>
      {insecureHttp ? <HttpConnectionWarning /> : null}
      {connection.verificationError && connection.verificationError !== "mixed-content" ? (
        <ErrorNotice kind={connection.verificationError} source={connection.source} />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          icon={<RefreshCwIcon />}
          loading={connection.isChecking}
          loadingLabel={t("commonChecking")}
          onClick={() => void connection.reverify()}
        >
          {t("optionsCheckConnection")}
        </Button>
        <Button variant="ghost" onClick={onChange}>
          {t("optionsChangeConnection")}
        </Button>
        {/* Destructive, but confirmed in a dialog, so not a danger key on the first click. */}
        <Button variant="ghost" onClick={onDisconnect}>
          {t("optionsDisconnect")}
        </Button>
      </div>
    </div>
  );
}

export function Options() {
  const active = useMemosConnection("active");
  const { reload } = useAuth();
  const [view, setView] = useState<SetupView | null>(null);
  const [choosingBusy, setChoosingBusy] = useState(false);
  const [localePreference, setLocalePreference] = useState<LocalePreference>(getLocalePreference);
  const [localeError, setLocaleError] = useState(false);
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const ready = active.status === "ready";
  const host = safeHost(active.instanceUrl);

  useEffect(() => {
    if (ready) setView(null);
  }, [ready]);

  const effectiveView: SetupView | null = view ?? (ready ? null : active.source === "usememos" ? "usememos" : "choice");
  const chooseUseMemos = async () => {
    setChoosingBusy(true);
    if (!ready) await sendBackgroundRequest({ type: "SELECT_USEMEMOS_SOURCE" }).catch(() => {});
    setChoosingBusy(false);
    setView("usememos");
  };

  const connected = async () => {
    await reload().catch(() => null);
    await active.reverify();
    setView(null);
  };

  const disconnect = async () => {
    setDisconnecting(true);
    try {
      await sendBackgroundRequest({ type: "DISCONNECT_CONNECTION" });
      writePendingSetup(false);
      await reload().catch(() => null);
      await active.reverify();
      setView("choice");
    } finally {
      setDisconnecting(false);
      setConfirmingDisconnect(false);
    }
  };

  const changeLocale = async (nextLocale: LocalePreference) => {
    setLocaleError(false);
    try {
      await updateLocalePreference(nextLocale);
      setLocalePreference(nextLocale);
      localizeDocument("optionsDocumentTitle");
    } catch {
      setLocaleError(true);
    }
  };

  const sub = ready && host && !active.verificationError ? t("optionsConnectedToHost", host) : t("optionsSetupClipper");
  const connectionTitle =
    ready && !effectiveView
      ? t(active.verificationError ? "optionsConnectToMemos" : "optionsMemosConnected")
      : effectiveView === "choice"
        ? t("optionsChooseHowToConnect")
        : t("optionsConnectToMemos");

  return (
    <div className="mx-auto max-w-2xl space-y-8 px-6 py-8">
      <div>
        <OptionsHeader sub={sub} locale={localePreference} onLocaleChange={changeLocale} />
        {localeError ? (
          <InlineStatus tone="danger" className="-mt-4 mb-6">
            {t("optionsLanguageSaveError")}
          </InlineStatus>
        ) : null}
        <StepRow
          n={1}
          state={ready && !effectiveView && !active.verificationError ? "done" : "active"}
          title={connectionTitle}
          // The line asks for a choice, so it shows only while the choice is on screen.
          summary={effectiveView === "choice" ? <span>{t("optionsConnectionSummary")}</span> : undefined}
        >
          {active.isChecking && active.source === null && view === null ? (
            <div className="mu-body flex items-center gap-2 text-mu-text-secondary" aria-busy="true">
              <Delayed>
                <Spinner label={t("commonLoading")} />
                {t("optionsCheckingConnection")}
              </Delayed>
            </div>
          ) : ready && !effectiveView ? (
            <ConnectedSummary connection={active} onChange={() => setView("choice")} onDisconnect={() => setConfirmingDisconnect(true)} />
          ) : effectiveView === "choice" ? (
            <MethodChoice
              busy={choosingBusy}
              onUseMemos={() => void chooseUseMemos()}
              onDirect={() => setView("direct")}
              {...(ready ? { onKeep: () => setView(null) } : {})}
            />
          ) : effectiveView === "direct" ? (
            <DirectSetup
              initialUrl={ready && active.source === "direct" ? active.instanceUrl : null}
              onBack={() => setView("choice")}
              onConnected={() => void connected()}
            />
          ) : (
            <UseMemosSetup
              replacing={ready && active.source !== "usememos"}
              onBack={() => setView("choice")}
              onConnected={() => void connected()}
            />
          )}
        </StepRow>
        <LocalTemplateStep enabled={ready && active.verificationError !== "unauthorized"} />
      </div>
      <AlertDialog.Root open={confirmingDisconnect} onOpenChange={setConfirmingDisconnect}>
        <AlertDialog.Popup>
          <AlertDialog.Title>{t("optionsDisconnectTitle")}</AlertDialog.Title>
          <AlertDialog.Description>{t("optionsDisconnectBody")}</AlertDialog.Description>
          <AlertDialog.Footer>
            <AlertDialog.Close render={<Button variant="ghost">{t("commonCancel")}</Button>} />
            <Button variant="danger" loading={disconnecting} onClick={() => void disconnect()}>
              {t("optionsDisconnect")}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Popup>
      </AlertDialog.Root>
    </div>
  );
}
