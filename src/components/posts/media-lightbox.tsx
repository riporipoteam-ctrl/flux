"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";

/**
 * Fullscreen picture viewer: click / double-tap / wheel / pinch to zoom,
 * drag to pan while zoomed, arrows or swipe-less nav for galleries, and an
 * optional action bar (publish, visibility toggle…) under the picture.
 */
export function MediaLightbox({
  open,
  urls,
  index,
  onClose,
  onIndex,
  actions,
  caption,
}: {
  open: boolean;
  urls: string[];
  index: number;
  onClose: () => void;
  onIndex: (i: number) => void;
  actions?: ReactNode;
  caption?: string;
}) {
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ dist: number; scale: number } | null>(null);
  const dragStart = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null);

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  useEffect(() => {
    if (open) resetZoom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, index]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") onIndex(Math.min(urls.length - 1, index + 1));
      if (e.key === "ArrowLeft") onIndex(Math.max(0, index - 1));
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, index, urls.length, onClose, onIndex]);

  const clampScale = (v: number) => Math.min(4, Math.max(1, v));

  return (
    <AnimatePresence>
      {open && urls[index] ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="flux-lightbox fixed inset-0 z-[130] flex items-center justify-center bg-black/92 backdrop-blur-md"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Picture viewer"
        >
          <button
            type="button"
            className="absolute right-4 top-4 z-10 rounded-full bg-white/10 p-2.5 text-white transition hover:bg-white/20"
            onClick={onClose}
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
          <button
            type="button"
            className="absolute right-[4.25rem] top-4 z-10 rounded-full bg-white/10 p-2.5 text-white transition hover:bg-white/20"
            onClick={(e) => {
              e.stopPropagation();
              if (scale > 1) resetZoom();
              else setScale(2);
            }}
            aria-label={scale > 1 ? "Zoom out" : "Zoom in"}
          >
            {scale > 1 ? <ZoomOut className="h-5 w-5" /> : <ZoomIn className="h-5 w-5" />}
          </button>

          {urls.length > 1 ? (
            <>
              <button
                type="button"
                className="absolute left-3 z-10 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
                onClick={(e) => {
                  e.stopPropagation();
                  onIndex(Math.max(0, index - 1));
                }}
                aria-label="Previous picture"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                className="absolute right-3 z-10 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
                onClick={(e) => {
                  e.stopPropagation();
                  onIndex(Math.min(urls.length - 1, index + 1));
                }}
                aria-label="Next picture"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          ) : null}

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={urls[index]}
            src={urls[index]}
            alt={caption || ""}
            draggable={false}
            className="flux-lightbox-img max-h-[84vh] max-w-[94vw] rounded-2xl object-contain shadow-2xl"
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
              cursor: scale > 1 ? "grab" : "zoom-in",
              touchAction: "none",
            }}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (scale > 1) resetZoom();
              else setScale(2.25);
            }}
            onWheel={(e) => {
              e.stopPropagation();
              setScale((s) => {
                const next = clampScale(s * (e.deltaY < 0 ? 1.15 : 0.87));
                if (next === 1) setOffset({ x: 0, y: 0 });
                return next;
              });
            }}
            onPointerDown={(e) => {
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (pointers.current.size === 2) {
                const [a, b] = [...pointers.current.values()];
                pinchStart.current = {
                  dist: Math.hypot(a.x - b.x, a.y - b.y),
                  scale,
                };
              } else {
                dragStart.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y, moved: false };
              }
            }}
            onPointerMove={(e) => {
              if (!pointers.current.has(e.pointerId)) return;
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (pointers.current.size === 2 && pinchStart.current) {
                const [a, b] = [...pointers.current.values()];
                const dist = Math.hypot(a.x - b.x, a.y - b.y);
                setScale(clampScale(pinchStart.current.scale * (dist / pinchStart.current.dist)));
              } else if (dragStart.current && scale > 1) {
                const dx = e.clientX - dragStart.current.x;
                const dy = e.clientY - dragStart.current.y;
                if (Math.abs(dx) + Math.abs(dy) > 4) dragStart.current.moved = true;
                setOffset({ x: dragStart.current.ox + dx, y: dragStart.current.oy + dy });
              }
            }}
            onPointerUp={(e) => {
              pointers.current.delete(e.pointerId);
              if (pointers.current.size < 2) pinchStart.current = null;
              dragStart.current = null;
              if (scale === 1) setOffset({ x: 0, y: 0 });
            }}
            onPointerCancel={(e) => {
              pointers.current.delete(e.pointerId);
              pinchStart.current = null;
              dragStart.current = null;
            }}
          />

          <div
            className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center gap-2 p-4"
            onClick={(e) => e.stopPropagation()}
          >
            {caption ? (
              <p className="max-w-xl text-center text-sm font-medium text-white/85">{caption}</p>
            ) : null}
            {actions ? <div className="flux-lightbox-actions">{actions}</div> : null}
            {urls.length > 1 ? (
              <p className="text-sm font-medium text-white/70">
                {index + 1} / {urls.length}
              </p>
            ) : null}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
