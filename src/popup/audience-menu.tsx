import { Button, Menu } from "@usememos/ui";
import { AstroidIcon, CheckIcon, ChevronDownIcon, EarthIcon, LockIcon, PlusIcon, UserLockIcon, UsersRoundIcon, XIcon } from "lucide-react";
import type { SaveErrorKind } from "@/lib/errors";
import { t } from "@/lib/i18n";
import type { SpaceSummary, Visibility } from "@/lib/memos-client";

/** A space's emoji, or the stand-in glyph. In a Menu row ui's `icon` slot sizes it; elsewhere `className` does. */
function SpaceGlyph({ space, className }: { space?: SpaceSummary; className?: string }) {
  return space?.icon?.emoji ? <span>{space.icon.emoji}</span> : <AstroidIcon className={className} />;
}

/** The same glyph boxed for the trigger, where no icon slot holds it. */
function SpaceMark({ space }: { space?: SpaceSummary }) {
  return (
    <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center mu-body rounded-mu-sm bg-mu-well">
      <SpaceGlyph space={space} className="mu-icon-sm text-mu-text-secondary" />
    </span>
  );
}

type Props = {
  visibility: Visibility;
  space?: string;
  onVisibilityChange: (value: Visibility) => void;
  onSpaceChange: (space?: string) => void;
  spaces: { status: "loading" | "ready" | "error"; items: SpaceSummary[]; errorKind?: SaveErrorKind };
  supportsSpaces: boolean;
  onRetry: () => void;
  onOpenSettings: () => void;
  disabled?: boolean;
};

export function AudienceMenu({
  visibility,
  space,
  onVisibilityChange,
  onSpaceChange,
  spaces,
  supportsSpaces,
  onRetry,
  onOpenSettings,
  disabled,
}: Props) {
  const options = {
    PRIVATE: { label: t("commonPrivate"), description: t("popupPrivateDescription"), icon: LockIcon },
    PROTECTED: { label: t("commonProtected"), description: t("popupProtectedDescription"), icon: UsersRoundIcon },
    PUBLIC: { label: t("commonPublic"), description: t("popupPublicDescription"), icon: EarthIcon },
    SPACE: { label: t("commonSpaceVisibility"), description: t("popupSpaceDescription"), icon: UserLockIcon },
  };
  const selected = options[visibility];
  const SelectedIcon = selected.icon;
  const titleCounts = new Map<string, number>();
  for (const item of spaces.items) titleCounts.set(item.title, (titleCounts.get(item.title) ?? 0) + 1);
  const label = (item: SpaceSummary) => ((titleCounts.get(item.title) ?? 0) > 1 ? `${item.title} (${item.name.slice(7)})` : item.title);
  const selectedSpace = spaces.items.find((item) => item.name === space);
  const destination = selectedSpace ? label(selectedSpace) : space?.slice(7);
  const summary = destination ? t("popupAudienceSummary", [destination, selected.label]) : selected.label;
  const choices = space && !selectedSpace ? [{ name: space, title: destination ?? space }, ...spaces.items] : spaces.items;
  const showSpace = supportsSpaces && (Boolean(space) || spaces.status !== "ready" || spaces.items.length > 0);
  const values: Visibility[] = ["PRIVATE", ...(supportsSpaces && space ? ["SPACE" as const] : []), "PROTECTED", "PUBLIC"];
  const tokenRejected = spaces.errorKind === "unauthorized";

  return (
    <Menu.Root>
      <Menu.Trigger
        render={<Button className="min-w-0 max-w-52 shrink justify-start" disabled={disabled} />}
        title={summary}
        aria-label={t("popupAudienceLabel", [t("popupVisibility"), summary])}
      >
        {/* Button puts children in one label span; this keeps them on one line. */}
        <span className="flex min-w-0 items-center gap-1">
          {destination && (
            <>
              <SpaceMark space={selectedSpace} />
              <span className="min-w-0 truncate">{destination}</span>
              <span aria-hidden="true" className="text-mu-text-secondary">
                ·
              </span>
            </>
          )}
          <SelectedIcon aria-hidden="true" className="mu-icon text-mu-text-secondary" />
          <span className="shrink-0">{selected.label}</span>
          <ChevronDownIcon aria-hidden="true" className="mu-icon-sm text-mu-text-secondary" />
        </span>
      </Menu.Trigger>
      <Menu.Popup side="top" align="start" aria-label={t("popupVisibility")}>
        <Menu.RadioGroup value={visibility} onValueChange={(value) => onVisibilityChange(value as Visibility)}>
          {values.map((value) => {
            const option = options[value];
            const Icon = option.icon;
            return (
              <Menu.RadioItem key={value} value={value} closeOnClick label={option.label} icon={<Icon />} description={option.description}>
                {option.label}
              </Menu.RadioItem>
            );
          })}
        </Menu.RadioGroup>
        {showSpace && (
          <>
            <Menu.Separator />
            <Menu.SubmenuRoot>
              <Menu.SubmenuTrigger
                label={destination ?? t("popupAddToSpace")}
                title={destination}
                icon={space ? <SpaceGlyph space={selectedSpace} /> : <PlusIcon />}
              >
                {destination ?? t("popupAddToSpace")}
              </Menu.SubmenuTrigger>
              <Menu.Popup
                side="inline-end"
                align="start"
                // The 380px popup rarely fits a second column beside a content-sized menu; sliding the
                // submenu over the parent's edge keeps it at its row instead of dropping it on top of the items.
                collisionAvoidance={{ side: "shift", align: "shift" }}
                className="w-44"
                aria-label={t("popupChooseSpace")}
              >
                {choices.map((item) => {
                  const isSelected = item.name === space;
                  const name = label(item);
                  return (
                    <Menu.Item
                      key={item.name}
                      className="group"
                      label={name}
                      title={name}
                      aria-label={isSelected ? t("popupRemoveFromSpace", name) : name}
                      icon={<SpaceGlyph space={item} />}
                      onClick={() => onSpaceChange(isSelected ? undefined : item.name)}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 flex-1 truncate">{name}</span>
                        {isSelected && (
                          <>
                            <CheckIcon aria-hidden="true" className="mu-icon-sm group-data-highlighted:hidden pointer-coarse:hidden" />
                            <XIcon aria-hidden="true" className="mu-icon-sm hidden group-data-highlighted:block pointer-coarse:block" />
                          </>
                        )}
                      </span>
                    </Menu.Item>
                  );
                })}
                {spaces.status === "loading" && <Menu.Item disabled>{t("popupSpacesLoading")}</Menu.Item>}
                {spaces.status === "error" && (
                  // The fix sits under the error as the row's description, so neither is cut in the narrow submenu.
                  <Menu.Item
                    closeOnClick={tokenRejected}
                    description={t(tokenRejected ? "commonOpenSettings" : "popupRetry")}
                    onClick={tokenRejected ? onOpenSettings : onRetry}
                  >
                    <span className="text-mu-danger">{t(tokenRejected ? "errorUnauthorizedTitle" : "popupSpacesLoadError")}</span>
                  </Menu.Item>
                )}
              </Menu.Popup>
            </Menu.SubmenuRoot>
          </>
        )}
      </Menu.Popup>
    </Menu.Root>
  );
}
