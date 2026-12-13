import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Settings2 } from "lucide-react";
import styles from "./ServicesTab.module.scss";

const GAP = 6;
const MARGIN = 8;

interface ManageDropdownProps {
  label: string;
  open: boolean;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}

/** “管理服务”按钮和弹出菜单：菜单挂到 body 上，下方放不下时向上展开，点外面或按 Esc 关闭。 */
export function ManageDropdown({ label, open, disabled, onOpenChange, children }: ManageDropdownProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: "hidden" });

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const t = triggerRef.current?.getBoundingClientRect();
      const m = menuRef.current?.getBoundingClientRect();
      if (!t || !m) return;
      const below = window.innerHeight - t.bottom - GAP - MARGIN;
      const up = below < m.height && t.top > below;
      const top = up ? t.top - GAP - m.height : t.bottom + GAP;
      const left = Math.min(Math.max(MARGIN, t.left), window.innerWidth - m.width - MARGIN);
      setPos({ top: Math.max(MARGIN, top), left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !triggerRef.current?.contains(target)) onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onOpenChange(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.actionPillBtn}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          if (!open) setPos({ visibility: "hidden" });
          onOpenChange(!open);
        }}
      >
        <Settings2 size={14} />
        <span>{label}</span>
        <ChevronDown size={14} />
      </button>
      {open &&
        createPortal(
          <div ref={menuRef} role="menu" className={styles.manageMenu} style={pos}>
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
