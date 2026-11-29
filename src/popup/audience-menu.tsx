import { Button, Menu } from "@usememos/ui";
import { AstroidIcon, CheckIcon, ChevronDownIcon, EarthIcon, LockIcon, PlusIcon, UserLockIcon, UsersIcon, XIcon } from "lucide-react";
import type { SaveErrorKind } from "@/lib/errors";
import { t } from "@/lib/i18n";
import type { SpaceSummary, Visibility } from "@/lib/memos-client";

/**
 * A Space's emoji, or the stand-in glyph. It is drawn one way everywhere: bare, in the icon
 * square of the row that holds it, exactly as the audience icon beside it. ui's `icon` slots size
 * the line icon; `space-emoji` (index.css) sizes the emoji to the same square.
 */
function SpaceGlyph({ space }: { space?: SpaceSummary }) {
  return space?.icon?.emoji ? (
    <span aria-hidden="true" className="space-emoji">
      {space.icon.emoji}
    </span>
  ) : (
    <AstroidIcon />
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
  // The same wording, icons, and order as the audience menu in Memos: each choice is named by
  // who can see the memo, so a row needs no second line to explain it.
  const options = {
    PRIVATE: { label: t("audiencePrivate"), icon: LockIcon },
    PROTECTED: { label: t("audienceProtected"), icon: UsersIcon },
    PUBLIC: { label: t("audiencePublic"), icon: EarthIcon },
    SPACE: { label: t("audienceSpace"), icon: UserLockIcon },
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
      {/* The leading glyph and the chevron sit in Button's own icon slots, so ui sets their size,
          the gap to the label and the tighter padding on an icon side. */}
      <Menu.Trigger
        render={
          <Button
            variant="ghost"
            className="min-w-0 max-w-52 shrink justify-start"
            disabled={disabled}
            icon={destination ? <SpaceGlyph space={selectedSpace} /> : <SelectedIcon />}
            iconEnd={<ChevronDownIcon className="mu-icon-sm" />}
          />
        }
        title={summary}
        aria-label={t("popupAudienceLabel", [t("popupVisibility"), summary])}
      >
        {destination ? (
          // Beside the Save button there is not room for a Space's name and a long audience
          // together, so the name stays whole up to a cap and the audience shortens: its icon
          // still says which it is, and the title has both in full.
          <span className="flex min-w-0 items-center gap-1">
            <span className="max-w-16 shrink-0 truncate">{destination}</span>
            <span aria-hidden="true" className="text-mu-text-secondary">
              ·
            </span>
            {/* The audience keeps the gap every icon and label have in this row; the dot sits
                closer to each side, as punctuation between the two. */}
            <span className="flex min-w-0 items-center gap-(--mu-row-gap)">
              <SelectedIcon aria-hidden="true" className="mu-icon" />
              <span className="min-w-0 truncate">{selected.label}</span>
            </span>
          </span>
        ) : (
          selected.label
        )}
      </Menu.Trigger>
      <Menu.Popup side="top" align="start" aria-label={t("popupVisibility")}>
        <Menu.RadioGroup value={visibility} onValueChange={(value) => onVisibilityChange(value as Visibility)}>
          <Menu.GroupLabel>{t("audienceHeading")}</Menu.GroupLabel>
          {values.map((value) => {
            const option = options[value];
            const Icon = option.icon;
            return (
              <Menu.RadioItem key={value} value={value} closeOnClick label={option.label} icon={<Icon />}>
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
                      // The selected Space is its own off switch: a check at rest, an ✕ under the
                      // pointer or keyboard, and always an ✕ on touch, which has no hover. It sits
                      // in the row's trailing slot, where the audience rows keep their check.
                      shortcut={
                        isSelected ? (
                          <span aria-hidden="true" className="flex">
                            <CheckIcon className="mu-icon-sm group-data-highlighted:hidden pointer-coarse:hidden" />
                            <XIcon className="mu-icon-sm hidden group-data-highlighted:block pointer-coarse:block" />
                          </span>
                        ) : undefined
                      }
                    >
                      {name}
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
