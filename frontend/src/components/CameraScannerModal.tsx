import { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { Camera, X } from 'lucide-react';
import { normalizeBarcode } from '../shared.ts';

interface CameraScannerModalProps {
  onDetected: (barcode: string) => void;
  onClose: () => void;
}

export function CameraScannerModal({ onDetected, onClose }: CameraScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    let controls: { stop: () => void } | null = null;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera access requires localhost or HTTPS in a modern browser.');
        setStarting(false);
        return;
      }

      const reader = new BrowserMultiFormatReader();
      const videoEl = videoRef.current;
      if (!videoEl) return;

      const handleResult = (rawText: string) => {
        if (!active) return;
        const code = normalizeBarcode(rawText);
        if (code) {
          active = false;
          controls?.stop();
          onDetectedRef.current(code);
        }
      };

      try {
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: 'environment' } }, audio: false },
          videoEl,
          (result) => {
            if (result) {
              handleResult(result.getText());
            }
          },
        );
        if (!active) {
          controls.stop();
          return;
        }
        setStarting(false);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? `Unable to start camera: ${err.message}`
            : 'Camera permission denied or no camera found.',
        );
        setStarting(false);
      }
    }

    startCamera();

    return () => {
      active = false;
      controls?.stop();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Camera className="h-4 w-4 text-emerald-600" />
            Camera Barcode Scanner
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs leading-relaxed text-rose-800">
              {error}
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-xl bg-slate-950">
              <video
                ref={videoRef}
                muted
                playsInline
                className="aspect-video w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-28 w-56 rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
              </div>
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center text-xs font-medium text-white">
                  Starting camera...
                </div>
              )}
            </div>
          )}

          <p className="mt-3 text-center text-xs text-slate-500">
            Hold any EAN-13, UPC, Code-128, or QR barcode inside the frame.
          </p>
        </div>
      </div>
    </div>
  );
}
