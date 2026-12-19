import { useEffect, useRef } from "react";
import { useBlocker } from "react-router-dom";

// A ref allows a successful save to navigate immediately, before React repaints.
export function useGuard(dirty: boolean, onDiscard?: () => void) {
  const active = useRef(dirty);
  active.current = dirty;
  useBlocker(() => {
    if (!active.current) return false;
    if (!window.confirm("Discard unsaved changes?")) return true;
    onDiscard?.();
    return false;
  });
  useEffect(() => {
    function beforeUnload(e: BeforeUnloadEvent) {
      if (active.current) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, []);
  return () => {
    active.current = false;
  };
}
