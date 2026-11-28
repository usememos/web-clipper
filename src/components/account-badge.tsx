import { Avatar } from "@base-ui/react/avatar";

export type AccountIdentity = { displayName: string; imageUrl?: string; email?: string };

export function AccountBadge({ identity, compact = false }: { identity: AccountIdentity; compact?: boolean }) {
  const fallback = identity.displayName.trim().charAt(0).toUpperCase() || "A";
  return (
    <div className="mu-body flex min-w-0 items-center gap-2">
      {/* ui leaves avatars to the product: Base UI for the image fallback, a size row and tokens for the look. */}
      <Avatar.Root
        className={`mu-base ${compact ? "mu-s-sm" : "mu-s-md"} inline-flex size-(--mu-row-height) shrink-0 select-none items-center justify-center overflow-hidden rounded-mu-full bg-mu-well text-mu-text-secondary`}
      >
        {identity.imageUrl ? <Avatar.Image src={identity.imageUrl} alt="" className="size-full object-cover" /> : null}
        <Avatar.Fallback className="flex size-full items-center justify-center">{fallback}</Avatar.Fallback>
      </Avatar.Root>
      <div className="min-w-0">
        <p className="mu-label truncate">{identity.displayName}</p>
        {!compact && identity.email ? <p className="mu-caption truncate text-mu-text-secondary">{identity.email}</p> : null}
      </div>
    </div>
  );
}
