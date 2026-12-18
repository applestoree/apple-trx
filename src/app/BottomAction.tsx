import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const BottomActionSlotContext = createContext<HTMLElement | null>(null);

export function BottomAction({ children }: { children: ReactNode }) {
  const target = useContext(BottomActionSlotContext);
  if (!target) return null;
  return createPortal(children, target);
}
