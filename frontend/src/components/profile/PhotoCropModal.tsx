"use client";

import { useEffect, useRef, useState } from "react";
import type { PhotoCropModalProps } from "../../types/components/profile/PhotoCropModal";

const VIEW_SIZE = 320;
const OUTPUT_SIZE = 512;
const MIN_ZOOM_PCT = 0;
const DEFAULT_ZOOM_PCT = 100;
const MAX_ZOOM_PCT = 300;
const MIN_SCALE_AT_ZERO = 0.2;

function pctToScale(pct: number): number {
  const clamped = Math.min(MAX_ZOOM_PCT, Math.max(MIN_ZOOM_PCT, pct));
  if (clamped <= 100) {
    return MIN_SCALE_AT_ZERO + (1 - MIN_SCALE_AT_ZERO) * (clamped / 100);
  }
  return clamped / 100;
}

function clampAxisOffset(pos: number, size: number): number {
  if (size >= VIEW_SIZE) {
    return Math.min(0, Math.max(VIEW_SIZE - size, pos));
  }
  return Math.min(VIEW_SIZE - size, Math.max(0, pos));
}

/**
 * Review step before a profile photo is uploaded: the image sits inside a
 * circular frame, can be dragged to reposition and zoomed (0%–300%) with the slider
 * or mouse wheel. Applying renders the framed square region to a 512px JPEG.
 */
export default function PhotoCropModal({
  file,
  title,
  hint,
  zoomLabel,
  cancelLabel,
  applyLabel,
  onClose,
  onApply,
}: PhotoCropModalProps) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [zoomPct, setZoomPct] = useState(DEFAULT_ZOOM_PCT);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const loaded = new Image();
    loaded.onload = () => {
      const base = Math.max(VIEW_SIZE / loaded.naturalWidth, VIEW_SIZE / loaded.naturalHeight);
      setOffset({
        x: (VIEW_SIZE - loaded.naturalWidth * base) / 2,
        y: (VIEW_SIZE - loaded.naturalHeight * base) / 2,
      });
      setZoomPct(DEFAULT_ZOOM_PCT);
      setImage(loaded);
    };
    loaded.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const baseScale = image
    ? Math.max(VIEW_SIZE / image.naturalWidth, VIEW_SIZE / image.naturalHeight)
    : 1;
  const currentScale = pctToScale(zoomPct);
  const displayWidth = image ? image.naturalWidth * baseScale * currentScale : VIEW_SIZE;
  const displayHeight = image ? image.naturalHeight * baseScale * currentScale : VIEW_SIZE;

  const clampOffset = (x: number, y: number, scaleFactor: number) => {
    if (!image) return { x, y };
    const dw = image.naturalWidth * baseScale * scaleFactor;
    const dh = image.naturalHeight * baseScale * scaleFactor;
    return {
      x: clampAxisOffset(x, dw),
      y: clampAxisOffset(y, dh),
    };
  };

  const applyZoomPct = (nextPct: number) => {
    const clampedPct = Math.round(Math.min(MAX_ZOOM_PCT, Math.max(MIN_ZOOM_PCT, nextPct)));
    const nextScale = pctToScale(clampedPct);
    const ratio = nextScale / currentScale;
    setOffset((prev) =>
      clampOffset(
        VIEW_SIZE / 2 - (VIEW_SIZE / 2 - prev.x) * ratio,
        VIEW_SIZE / 2 - (VIEW_SIZE / 2 - prev.y) * ratio,
        nextScale,
      ),
    );
    setZoomPct(clampedPct);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
    const move = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      setOffset(
        clampOffset(
          dragRef.current.origX + (ev.clientX - dragRef.current.startX),
          dragRef.current.origY + (ev.clientY - dragRef.current.startY),
          currentScale,
        ),
      );
    };
    const up = () => {
      dragRef.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const handleApply = () => {
    if (!image) return;
    setBusy(true);
    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setBusy(false);
      return;
    }
    const outScale = OUTPUT_SIZE / VIEW_SIZE;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.drawImage(
      image,
      0,
      0,
      image.naturalWidth,
      image.naturalHeight,
      offset.x * outScale,
      offset.y * outScale,
      displayWidth * outScale,
      displayHeight * outScale,
    );
    canvas.toBlob(
      (blob) => {
        setBusy(false);
        if (blob) onApply(new File([blob], "profile.jpg", { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.9,
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl dark:bg-slate-900">
        <h2 className="mb-1 text-lg font-bold">{title}</h2>
        <p className="mb-4 text-sm text-slate-500">{hint}</p>

        <div
          className="relative mx-auto aspect-square w-full max-w-[320px] cursor-grab touch-none overflow-hidden rounded-full bg-slate-100 select-none dark:bg-slate-800"
          onPointerDown={onPointerDown}
          onWheel={(e) => {
            e.preventDefault();
            applyZoomPct(zoomPct + (e.deltaY < 0 ? 10 : -10));
          }}
          aria-label={title}
        >
          {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={image.src}
              alt=""
              draggable={false}
              className="absolute max-w-none"
              style={{
                width: displayWidth,
                height: displayHeight,
                left: offset.x,
                top: offset.y,
              }}
            />
          )}
        </div>

        <label htmlFor="photo-crop-zoom" className="mt-5 mb-1.5 flex items-center justify-between text-xs font-semibold">
          <span>
            {zoomLabel}: {zoomPct}%
          </span>
          {zoomPct !== DEFAULT_ZOOM_PCT && (
            <button
              type="button"
              onClick={() => applyZoomPct(DEFAULT_ZOOM_PCT)}
              className="text-[11px] font-medium text-[#fa1fa6] hover:underline"
            >
              100%
            </button>
          )}
        </label>
        <input
          id="photo-crop-zoom"
          type="range"
          min={MIN_ZOOM_PCT}
          max={MAX_ZOOM_PCT}
          step={1}
          value={zoomPct}
          onChange={(e) => applyZoomPct(Number(e.target.value))}
          className="w-full cursor-pointer accent-[#ff66c4]"
        />

        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold transition hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={!image || busy}
            onClick={handleApply}
            className="flex-1 rounded-xl bg-[#ff66c4] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#fa1fa6] disabled:opacity-40"
          >
            {applyLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
