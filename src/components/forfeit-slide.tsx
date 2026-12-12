"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { haptic } from "@/lib/haptics-client";

/**
 * Slide to confirm (owner, 2026-12-09): the last step of the clubhouse Forfeit. The thumb has to be dragged the whole way across;
 * let go early and it springs back, so a stray tap or a half swipe never forfeits. On a keyboard the arrow keys move it, End takes it home.
 */
const DONE_AT = 0.92;

export default function ForfeitSlide({ disabled, label, onConfirm }: { disabled?: boolean; label: string; onConfirm: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLButtonElement>(null);
  const start = useRef<{ x: number; from: number } | null>(null);
  const [share, setShareState] = useState(0);
  const latest = useRef(0);   // the release reads this, not the last render's value: a quick swipe can let go before React draws
  const setShare = (value: number) => { latest.current = value; setShareState(value); };
  const [dragging, setDragging] = useState(false);
  const [roomPx, setRoomPx] = useState(0);   // measured in the handlers (never while drawing): how far the thumb can travel
  const [done, setDone] = useState(false);

  const room = () => Math.max(1, (track.current?.clientWidth ?? 1) - (thumb.current?.offsetWidth ?? 0) - 8);
  const measure = () => { const value = room(); setRoomPx(value); return value; };
  const finish = () => { measure();  setShare(1); setDone(true); haptic("lockIn"); onConfirm(); };
  const settle = (value: number) => { if (value >= DONE_AT) finish(); else setShare(0); };

  function down(event: PointerEvent<HTMLButtonElement>) {
    if (disabled || done) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, from: latest.current };
    measure();
    setDragging(true);
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    if (!start.current) return;
    setShare(Math.min(1, Math.max(0, start.current.from + (event.clientX - start.current.x) / Math.max(1, roomPx))));
  }
  function up() {
    if (!start.current) return;
    start.current = null;
    setDragging(false);
    settle(latest.current);
  }
  function key(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled || done) return;
    if (event.key === "ArrowRight") { event.preventDefault(); measure(); const next = Math.min(1, latest.current + 0.25); if (next >= 1) finish(); else setShare(next); }
    else if (event.key === "ArrowLeft" || event.key === "Home") { event.preventDefault(); setShare(0); }
    else if (event.key === "End") { event.preventDefault(); finish(); }
  }

  return (
    <div className="forfeit-slide" data-done={done || undefined} data-dragging={dragging || undefined} ref={track} style={{ "--slide": share } as React.CSSProperties}>
      <span aria-hidden="true" className="forfeit-slide-label">{label}</span>
      <button
        aria-label={label}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={Math.round(share * 100)}
        className="forfeit-slide-thumb"
        disabled={disabled}
        onKeyDown={key}
        onLostPointerCapture={up}
        onPointerCancel={up}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        role="slider"
        style={{ transform: `translateX(${share * roomPx}px)` }}
        type="button"
      >
        <span aria-hidden="true">›</span>
      </button>
    </div>
  );
}
