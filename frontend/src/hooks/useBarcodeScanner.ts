import { useEffect, useRef } from 'react';
import { normalizeBarcode } from '../shared.ts';

export interface BarcodeScannerOptions {
  enabled: boolean;
  onScan: (barcode: string) => void;
  minLength?: number;
  maxInterKeyMs?: number;
  dedupeWindowMs?: number;
  timeoutCommitMs?: number | null;
}

/**
 * Global keyboard-wedge barcode scanner listener.
 * Distinguishes fast scanner keystroke bursts from normal human typing,
 * ignores key-repeat events, and deduplicates double-triggers.
 */
export function useBarcodeScanner({
  enabled,
  onScan,
  minLength = 4,
  maxInterKeyMs = 60,
  dedupeWindowMs = 400,
  timeoutCommitMs = null,
}: BarcodeScannerOptions) {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    let buffer = '';
    let lastKeyTime = 0;
    let lastScanCode = '';
    let lastScanTime = 0;
    let commitTimer: ReturnType<typeof setTimeout> | null = null;

    function resetBuffer() {
      buffer = '';
      if (commitTimer) {
        clearTimeout(commitTimer);
        commitTimer = null;
      }
    }

    function commit() {
      const code = normalizeBarcode(buffer);
      resetBuffer();
      if (code.length < minLength) return;

      const now = Date.now();
      if (code === lastScanCode && now - lastScanTime < dedupeWindowMs) {
        return;
      }
      lastScanCode = code;
      lastScanTime = now;
      onScanRef.current(code);
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.repeat) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const isBarcodeInput = target?.dataset?.barcodeInput === 'true';
      const isTextInput =
        !isBarcodeInput &&
        (target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.isContentEditable);

      const now = Date.now();

      if (e.key === 'Enter') {
        if (buffer.length >= minLength) {
          e.preventDefault();
          commit();
        } else {
          resetBuffer();
        }
        return;
      }

      if (e.key.length !== 1) return;

      // Inside regular inputs, only capture if inter-key speed clearly indicates a scanner burst
      if (isTextInput && now - lastKeyTime > maxInterKeyMs && buffer.length === 0) {
        lastKeyTime = now;
        return;
      }

      if (buffer.length > 0 && now - lastKeyTime > maxInterKeyMs) {
        buffer = '';
      }

      buffer += e.key;
      lastKeyTime = now;

      if (timeoutCommitMs && timeoutCommitMs > 0) {
        if (commitTimer) clearTimeout(commitTimer);
        commitTimer = setTimeout(() => {
          if (buffer.length >= minLength) {
            commit();
          } else {
            resetBuffer();
          }
        }, timeoutCommitMs);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      resetBuffer();
    };
  }, [enabled, minLength, maxInterKeyMs, dedupeWindowMs, timeoutCommitMs]);
}
