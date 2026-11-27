import type {
  ComponentPropsWithRef,
  MouseEventHandler,
  PropsWithChildren,
} from "react";

import { createContext, use } from "react";

import { cn } from "@/utils";

/**
 * Shared styles for any row rendered inside the graph context menu so that
 * action items and submenu toggles look the same.
 */
export const contextMenuItemStyles =
  "text-text-primary [&_svg]:text-primary-dark hover:bg-background-secondary line-clamp-1 flex w-full flex-row items-center gap-3 rounded-sm px-3 py-2 hover:cursor-pointer [&_svg]:size-5";

const ContextMenuCloseContext = createContext<(() => void) | undefined>(
  undefined,
);

export function ContextMenuCloseProvider({
  onClose,
  children,
}: PropsWithChildren<{ onClose: () => void }>) {
  return (
    <ContextMenuCloseContext.Provider value={onClose}>
      {children}
    </ContextMenuCloseContext.Provider>
  );
}

export function useContextMenuClose() {
  const value = use(ContextMenuCloseContext);
  if (!value) {
    throw new Error(
      "useContextMenuClose must be used within a ContextMenu component",
    );
  }
  return value;
}

export function ContextMenuContent({ children }: PropsWithChildren) {
  return (
    <div className="bg-background-default rounded-lg p-1 shadow-lg">
      {children}
    </div>
  );
}

export function ContextMenuItem({
  className,
  onClick,
  ...props
}: ComponentPropsWithRef<"button"> & {
  onClick: MouseEventHandler<HTMLDivElement>;
}) {
  const onClose = useContextMenuClose();
  const handleClick: MouseEventHandler<HTMLButtonElement> = e => {
    onClick?.(e);
    onClose();
  };

  return (
    <button
      className={cn(contextMenuItemStyles, className)}
      onClick={handleClick}
      {...props}
    />
  );
}

export function ContextMenuTitle({
  className,
  ...props
}: ComponentPropsWithRef<"div">) {
  return (
    <div
      className={cn(
        "text-text-primary [&_svg]:text-primary-dark line-clamp-1 flex flex-row items-center gap-3 rounded-sm px-3 py-2 font-bold [&_svg]:size-5",
        className,
      )}
      {...props}
    />
  );
}
