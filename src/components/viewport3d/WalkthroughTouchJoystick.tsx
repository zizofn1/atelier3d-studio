import { useEffect, useRef, useState } from 'react';
import { walkthroughTouchInput } from './WalkthroughControls';

interface WalkthroughTouchJoystickProps {
  onActivity?: () => void;
}

const MAX_RADIUS_PX = 36;

export function WalkthroughTouchJoystick({ onActivity }: WalkthroughTouchJoystickProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    return () => {
      walkthroughTouchInput.forward = 0;
      walkthroughTouchInput.right = 0;
    };
  }, []);

  const updateFromClient = (clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > MAX_RADIUS_PX) {
      dx = (dx / dist) * MAX_RADIUS_PX;
      dy = (dy / dist) * MAX_RADIUS_PX;
    }
    setKnobOffset({ x: dx, y: dy });
    walkthroughTouchInput.right = dx / MAX_RADIUS_PX;
    walkthroughTouchInput.forward = -dy / MAX_RADIUS_PX;
    onActivity?.();
  };

  const reset = () => {
    pointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    walkthroughTouchInput.forward = 0;
    walkthroughTouchInput.right = 0;
  };

  return (
    <div
      ref={padRef}
      data-testid="walkthrough-touch-joystick"
      role="group"
      aria-label="Joystick déplacement visite libre"
      onPointerDown={(e) => {
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        reset();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        reset();
      }}
      className="atelier-glass pointer-events-auto relative flex h-24 w-24 touch-none select-none items-center justify-center rounded-full border shadow-xl"
    >
      <div
        className="h-10 w-10 rounded-full border border-atelier-accent bg-atelier-accent/70 shadow-md"
        style={{
          transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
        }}
      />
    </div>
  );
}
