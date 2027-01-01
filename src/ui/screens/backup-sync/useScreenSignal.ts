import { useCallback, useEffect, useRef } from "react";

/** Gives the signal that is aborted when the screen closes; another screen on top does not close it. */
export function useScreenSignal(): () => AbortSignal | undefined {
  const controllerRef = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    return () => controller.abort();
  }, []);
  return useCallback(() => controllerRef.current?.signal, []);
}
