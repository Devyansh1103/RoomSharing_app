"use client";

import { Heart, RotateCcw, UsersRound, X } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { EmptyState } from "@/components/feedback/states";
import { RoommateProfileCard } from "@/components/product/roommate-card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { RoommateDecision } from "@/features/demo-session/demo-session";
import type { RoommateProfile } from "@/types/domain";

const SWIPE_THRESHOLD = 110;

export interface SwipeDeckProps {
  queue: RoommateProfile[];
  total: number;
  onDecide: (profile: RoommateProfile, decision: RoommateDecision) => void;
  onViewProfile: (profile: RoommateProfile) => void;
  onStartOver: () => void;
  onBrowseAll: () => void;
}

/**
 * One-at-a-time discovery. Dragging the card left/right is an optional shortcut for pointer
 * and touch users; the Interested / Not for me buttons are always available and are the
 * primary, keyboard-accessible path. `touch-action: pan-y` keeps vertical scrolling working.
 */
export function SwipeDeck({
  queue,
  total,
  onDecide,
  onViewProfile,
  onStartOver,
  onBrowseAll,
}: SwipeDeckProps) {
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  // Gesture bookkeeping lives in a ref so fast pointer events never read stale state.
  const gesture = useRef<{ x: number; y: number; id: number; dx: number; active: boolean } | null>(
    null,
  );

  const current = queue[0];
  const next = queue[1];

  if (!current) {
    return (
      <EmptyState
        size="page"
        headingLevel="h2"
        icon={<UsersRound />}
        title="You've seen everyone in this sample"
        description="In the full app, new people appear as they join. You can start this preview over or browse all sample profiles."
        action={
          <>
            <Button
              variant="secondary"
              leadingIcon={<RotateCcw aria-hidden="true" className="size-4" />}
              onClick={onStartOver}
            >
              Start over
            </Button>
            <Button onClick={onBrowseAll}>Browse all</Button>
          </>
        }
      />
    );
  }

  const decide = (decision: RoommateDecision) => {
    setDragX(0);
    onDecide(current, decision);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    // Let buttons and links inside the card handle their own clicks.
    if ((event.target as HTMLElement).closest("button, a")) return;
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
    if (g.dx > SWIPE_THRESHOLD) decide("interested");
    else if (g.dx < -SWIPE_THRESHOLD) decide("passed");
    else setDragX(0);
  };

  const intent = dragX > 40 ? "interested" : dragX < -40 ? "passed" : null;
  const position = total - queue.length + 1;

  return (
    <div>
      <p className="mb-3 text-center text-caption text-ink-muted" aria-live="polite">
        Profile {position} of {total}
      </p>
      <div className="relative">
        {next && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-3 -bottom-2 rounded-xl border border-line bg-surface-muted"
          />
        )}
        <div
          key={current.id}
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
          )}
          style={{ transform: `translateX(${dragX}px) rotate(${dragX / 24}deg)` }}
        >
          <RoommateProfileCard
            profile={current}
            variant="feature"
            headingLevel="h2"
            onPass={() => decide("passed")}
            onInterested={() => decide("interested")}
            onViewProfile={() => onViewProfile(current)}
          />
          {intent && (
            <span
              aria-hidden="true"
              className={cn(
                "absolute top-20 inline-flex items-center gap-2 rounded-lg border-2 bg-surface px-3 py-1.5 text-subheading font-bold shadow-md",
                intent === "interested"
                  ? "left-6 -rotate-6 border-coral-600 text-coral-700"
                  : "right-6 rotate-6 border-ink-muted text-ink-muted",
              )}
            >
              {intent === "interested" ? <Heart className="size-5" /> : <X className="size-5" />}
              {intent === "interested" ? "Interested" : "Not for me"}
            </span>
          )}
        </div>
      </div>
      <p className="mt-3 text-center text-caption text-ink-muted">
        Tip: on touch screens you can also drag the card right or left.
      </p>
    </div>
  );
}
