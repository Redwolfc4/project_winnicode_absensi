"use client";

import { useEffect, useRef, useState } from "react";

const VIEW_SIZE = 320;
const OUTPUT_SIZE = 512;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

interface PhotoCropModalProps {
  file: File;
  title: string;
  hint: string;
  zoomLabel: string;
  cancelLabel: string;
  applyLabel: string;
  onClose: () => void;
  onApply: (file: File) => void;
}

/**
 * Review step before a profile photo is uploaded: the image sits inside a
 * circular frame, can be dragged to reposition and zoomed with the slider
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
  const [zoom, setZoom] = useState(1);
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
      setZoom(1);
      setImage(loaded);
    };
    loaded.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const baseScale = image
    ? Math.max(VIEW_SIZE / image.naturalWidth, VIEW_SIZE / image.naturalHeight)
    : 1;
  const displayWidth = image ? image.naturalWidth * baseScale * zoom : VIEW_SIZE;
  const displayHeight = image ? image.naturalHeight * baseScale * zoom : VIEW_SIZE;

  const clampOffset = (x: number, y: number, nextZoom: number) => {
    if (!image) return { x, y };
    const dw = image.naturalWidth * baseScale * nextZoom;
    const dh = image.naturalHeight * baseScale * nextZoom;
    return {
      x: Math.min(0, Math.max(VIEW_SIZE - dw, x)),
      y: Math.min(0, Math.max(VIEW_SIZE - dh, y)),
    };
  };

  const applyZoom = (nextZoom: number) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
    // Keep the frame centre stable while scaling.
    const ratio = clamped / zoom;
    setOffset((prev) =>
      clampOffset(
        VIEW_SIZE / 2 - (VIEW_SIZE / 2 - prev.x) * ratio,
        VIEW_SIZE / 2 - (VIEW_SIZE / 2 - prev.y) * ratio,
        clamped,
      ),
    );
    setZoom(clamped);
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
          zoom,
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
    const scale = baseScale * zoom;
    const srcSize = VIEW_SIZE / scale;
    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_SIZE;
    canvas.height = OUTPUT_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setBusy(false);
      return;
    }
    ctx.drawImage(
      image,
      -offset.x / scale,
      -offset.y / scale,
      srcSize,
      srcSize,
      0,
      0,
      OUTPUT_SIZE,
      OUTPUT_SIZE,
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
          onWheel={(e) => applyZoom(zoom * (e.deltaY < 0 ? 1.1 : 0.9))}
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

        <label htmlFor="photo-crop-zoom" className="mt-5 mb-1.5 block text-xs font-semibold">
          {zoomLabel}: {Math.round(zoom * 100)}%
        </label>
        <input
          id="photo-crop-zoom"
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={zoom}
          onChange={(e) => applyZoom(Number(e.target.value))}
          className="w-full accent-[#ff66c4]"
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
