import {
  ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

export type PopoverAlign = "start" | "end" | "stretch";

interface PopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  children: ReactNode;
  /** Минимальная ширина панели; по умолчанию = ширина якоря */
  minWidth?: number;
  align?: PopoverAlign;
  /** Дополнительный отступ от края окна */
  offset?: number;
  className?: string;
}

interface Position {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: "bottom" | "top";
}

function computePosition(
  anchor: HTMLElement,
  panel: HTMLElement | null,
  align: PopoverAlign,
  offset: number,
  minWidth?: number
): Position {
  const rect = anchor.getBoundingClientRect();
  const gap = 6;
  const viewportPad = 8;
  const width = Math.max(minWidth ?? 0, align === "stretch" ? rect.width : minWidth ?? rect.width);
  const estimatedHeight = panel?.offsetHeight || 280;

  const spaceBelow = window.innerHeight - rect.bottom - viewportPad;
  const spaceAbove = rect.top - viewportPad;
  const placement: "bottom" | "top" =
    spaceBelow >= Math.min(estimatedHeight, 220) || spaceBelow >= spaceAbove ? "bottom" : "top";

  const maxHeight =
    placement === "bottom"
      ? Math.max(160, spaceBelow - gap)
      : Math.max(160, spaceAbove - gap);

  let left = rect.left;
  if (align === "end") left = rect.right - width;
  if (align === "start" || align === "stretch") left = rect.left;

  left = Math.min(Math.max(viewportPad, left), window.innerWidth - width - viewportPad);

  const top =
    placement === "bottom"
      ? rect.bottom + gap + offset
      : Math.max(viewportPad, rect.top - gap - offset - Math.min(estimatedHeight, maxHeight));

  return { top, left, width, maxHeight, placement };
}

/** Всплывающая стеклянная панель, привязанная к якорю (через portal). */
export function Popover({
  open,
  onClose,
  anchorRef,
  children,
  minWidth,
  align = "stretch",
  offset = 0,
  className = "",
}: PopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Position | null>(null);

  const update = useCallback(() => {
    if (!open || !anchorRef.current) return;
    setPos(computePosition(anchorRef.current, panelRef.current, align, offset, minWidth));
  }, [open, anchorRef, align, offset, minWidth]);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    update();
    // повтор после первого рендера — чтобы учесть реальную высоту панели
    const id = requestAnimationFrame(update);
    return () => cancelAnimationFrame(id);
  }, [open, update, children]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onPointer = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    const onScroll = () => update();
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, onClose, anchorRef, update]);

  if (!open || !pos) return null;

  return createPortal(
    <div
      ref={panelRef}
      role="listbox"
      className={`glass fixed z-[80] overflow-hidden rounded-2xl p-1.5 animate-scale-in ${className}`}
      style={{
        top: pos.top,
        left: pos.left,
        width: pos.width,
        maxHeight: pos.maxHeight,
        transformOrigin: pos.placement === "bottom" ? "top center" : "bottom center",
      }}
    >
      <div className="max-h-[inherit] overflow-y-auto overscroll-contain">{children}</div>
    </div>,
    document.body
  );
}

export function usePopoverState(initial = false) {
  const [open, setOpen] = useState(initial);
  const id = useId();
  const toggle = () => setOpen((v) => !v);
  const close = () => setOpen(false);
  return { open, setOpen, toggle, close, id };
}
