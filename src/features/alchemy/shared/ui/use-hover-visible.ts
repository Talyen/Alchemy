import { isFocusNavigationEnabled } from "./dialogs/focus-input";
import { useCallback, useEffect, useRef, useState } from "react";

export function useHoverVisible<T extends HTMLElement = HTMLDivElement>(options?: {
  holdMs?: number;
  focusWithinGuard?: boolean;
  interactive?: boolean;
  suspended?: boolean;
  isHovered?: boolean;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
}) {
  const triggerRef = useRef<T>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const {
    holdMs = 0,
    focusWithinGuard = false,
    interactive,
    suspended = false,
    isHovered,
    onHoverStart,
    onHoverEnd,
  } = options ?? {};
  const isControlled = isHovered !== undefined;
  const [uncontrolledVisible, setUncontrolledVisible] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [previousInteractive, setPreviousInteractive] = useState(interactive);
  const pointerInside = useRef(false);
  const focusInside = useRef(false);

  useEffect(() => {
    if (interactive !== false) return;
    pointerInside.current = false;
    focusInside.current = false;
  }, [interactive]);

  // Disabled triggers can lose their leave/blur handlers before those events arrive.
  if (previousInteractive !== interactive) {
    setPreviousInteractive(interactive);
    if (interactive === false) {
      setUncontrolledVisible(false);
      setMounted(false);
      setDismissed(false);
    }
  }

  const visible = interactive !== false && !suspended && !dismissed && (isHovered ?? uncontrolledVisible);

  const doShow = useCallback(() => {
    if (interactive === false || suspended) return;
    if (!isControlled) setUncontrolledVisible(true);
    onHoverStart?.();
  }, [interactive, suspended, isControlled, onHoverStart]);

  const doHide = useCallback(
    (checkFocusWithin: boolean) => {
      if (
        checkFocusWithin &&
        isFocusNavigationEnabled() &&
        (focusInside.current || (focusWithinGuard && wrapperRef.current?.matches(":focus-within")))
      )
        return;
      if (interactive === false) return;
      if (!isControlled) setUncontrolledVisible(false);
      onHoverEnd?.();
    },
    [focusWithinGuard, interactive, isControlled, onHoverEnd],
  );

  useEffect(() => {
    if (!visible) return;
    const onWheel = () => {
      focusInside.current = false;
      if (!pointerInside.current) doHide(false);
    };
    document.addEventListener("wheel", onWheel, { capture: true, passive: true });
    return () => {
      document.removeEventListener("wheel", onWheel, true);
    };
  }, [visible, doHide]);

  const handleHoverStart = useCallback(
    (event?: { type: string }) => {
      if (event?.type === "focus") {
        if (!isFocusNavigationEnabled()) return;
        focusInside.current = true;
      } else pointerInside.current = true;
      if (!dismissed) doShow();
    },
    [dismissed, doShow],
  );
  const handleFocus = useCallback(() => {
    if (!isFocusNavigationEnabled()) return;
    focusInside.current = true;
    if (!dismissed) doShow();
  }, [dismissed, doShow]);
  const handleMouseMove = useCallback(() => {
    pointerInside.current = true;
    if (!suspended && dismissed) {
      setDismissed(false);
      doShow();
    }
  }, [dismissed, suspended, doShow]);
  const handleMouseLeave = useCallback(() => {
    pointerInside.current = false;
    if (!suspended) setDismissed(false);
    doHide(true);
  }, [suspended, doHide]);
  const handleBlur = useCallback(
    (event?: { relatedTarget: EventTarget | null }) => {
      const next = event?.relatedTarget;
      if (next instanceof Node && (wrapperRef.current?.contains(next) || triggerRef.current?.contains(next))) return;
      focusInside.current = false;
      if (!suspended) setDismissed(false);
      if (!pointerInside.current) doHide(false);
    },
    [suspended, doHide],
  );
  const dismiss = useCallback(() => {
    setDismissed(true);
    doHide(false);
  }, [doHide]);

  if (holdMs > 0 && visible && !mounted) {
    setMounted(true);
  }

  useEffect(() => {
    if (holdMs <= 0 || visible || !mounted) return;
    const timer = window.setTimeout(() => setMounted(false), holdMs);
    return () => window.clearTimeout(timer);
  }, [visible, mounted, holdMs]);

  const hoverProps = {
    onMouseEnter: handleHoverStart,
    onMouseLeave: handleMouseLeave,
    onFocusCapture: handleFocus,
    onBlurCapture: handleBlur,
  };
  return {
    hoverProps,
    ...hoverProps,
    triggerRef,
    wrapperRef,
    visible,
    mounted: holdMs > 0 ? mounted : visible,
    showPopup: holdMs > 0 ? (interactive === false || suspended ? false : visible || mounted) : visible,
    onMouseMove: handleMouseMove,
    dismiss,
  };
}
