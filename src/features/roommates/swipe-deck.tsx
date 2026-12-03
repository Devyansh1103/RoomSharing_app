"use client";

import { Heart, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { RoommateProfileCard, type RoommateCardData } from "@/components/product/roommate-card";
import { cn } from "@/lib/cn";
import type { RoommateActionValue } from "@/lib/discovery/types";

const SWIPE_THRESHOLD = 110;

export interface SwipeDeckProps {
  /** The person on top of the deck; `empty` is shown when there is none. */
  current: RoommateCardData | undefined;
  hasNext: boolean;
  /** A decision is being saved: the card can't be swiped or decided again until it settles. */
  busy: boolean;
  onDecide: (action: RoommateActionValue) => void;
  onViewProfile: () => void;
  empty: ReactNode;
}

/**
 * One-at-a-time discovery. The Interested / Not for me buttons are the primary path (and work
 * with the keyboard); dragging the card right/left is a shortcut for pointer and touch users,
 * and ← / → do the same while focus is inside the deck. The card only leaves once the
 * decision is saved, so a failed request never silently loses a choice.
 * `touch-action: pan-y` keeps vertical scrolling working on touch screens.
 */
export function SwipeDeck({
  current,
  hasNext,
  busy,
  onDecide,
  onViewProfile,
  empty,
}: SwipeDeckProps) {
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  // Gesture bookkeeping lives in a ref so fast pointer events never read stale state.
  const gesture = useRef<{ x: number; y: number; id: number; dx: number; active: boolean } | null>(
    null,
  );
  const [lastId, setLastId] = useState(current?.id);
  const [wasBusy, setWasBusy] = useState(busy);
  // A new person on top starts centred. A swiped card waits off-centre while its decision is
  // saved; if saving fails (same person still on top) it springs back.
  if (current?.id !== lastId || busy !== wasBusy) {
    setLastId(current?.id);
    setWasBusy(busy);
    if (!busy) setDragX(0);
  }

  if (!current) return <>{empty}</>;

  const decide = (action: RoommateActionValue) => {
    if (busy) return;
    onDecide(action);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Let buttons and links inside the card handle their own clicks.
    if (busy || (event.target as HTMLElement).closest("button, a")) return;
    gesture.current = {
      x: event.clientX,
      y: event.clientY,
      id: event.pointerId,
      dx: 0,
      active: false,
    };
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (!g.active) {
      // Only treat clearly horizontal movement as a swipe; vertical movement scrolls.
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      g.active = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    g.dx = dx;
    setDragX(dx);
  };

  const endDrag = () => {
    const g = gesture.current;
    gesture.current = null;
    setDragging(false);
    if (!g?.active) return;
    // Below the threshold — or while saving — the card springs back.
    if (g.dx > SWIPE_THRESHOLD && !busy) decide("LIKE");
    else if (g.dx < -SWIPE_THRESHOLD && !busy) decide("PASS");
    else setDragX(0);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      decide("LIKE");
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      decide("PASS");
    }
  };

  const intent = dragX > 40 ? "LIKE" : dragX < -40 ? "PASS" : null;

  return (
    <div onKeyDown={onKeyDown} aria-keyshortcuts="ArrowLeft ArrowRight">
      <p className="sr-only" aria-live="polite">
        Now showing {current.displayName}.
      </p>
      <div className="relative">
        {hasNext && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-3 -bottom-2 rounded-xl border border-line bg-surface-muted"
          />
        )}
        <div
          key={current.id}
          data-testid="swipe-card"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={() => {
            // A cancelled gesture (e.g. the browser took over scrolling) never decides.
            gesture.current = null;
            setDragging(false);
            setDragX(0);
          }}
          className={cn(
            // touch-action is resolved only up to the nearest scroll container, and the card
            // (overflow: hidden) is one — so pan-y must be set on the descendants too.
            "relative animate-fade-in touch-pan-y select-none [&_*]:touch-pan-y",
            !dragging && "transition-transform duration-200 ease-out",
            busy && "opacity-80",
          )}
          style={{ transform: `translateX(${dragX}px) rotate(${dragX / 24}deg)` }}
        >
          <RoommateProfileCard
            profile={current}
            variant="feature"
            headingLevel="h2"
            hideCompatibility
            actionsDisabled={busy}
            onPass={() => decide("PASS")}
            onInterested={() => decide("LIKE")}
            onViewProfile={onViewProfile}
          />
          {intent && (
            <span
              aria-hidden="true"
              className={cn(
                "absolute top-20 inline-flex items-center gap-2 rounded-lg border-2 bg-surface px-3 py-1.5 text-subheading font-bold shadow-md",
                intent === "LIKE"
                  ? "left-6 -rotate-6 border-coral-600 text-coral-700"
                  : "right-6 rotate-6 border-ink-muted text-ink-muted",
              )}
            >
              {intent === "LIKE" ? <Heart className="size-5" /> : <X className="size-5" />}
              {intent === "LIKE" ? "Interested" : "Not for me"}
            </span>
          )}
        </div>
      </div>
      <p className="mt-3 text-center text-caption text-ink-muted">
        {busy ? "Saving your choice…" : "Tip: drag the card right or left, or use the ← → keys."}
      </p>
    </div>
  );
}
