export type SwipePoint = { x: number; y: number };
export type SwipeDirection = "left" | "right";

const SWIPE_THRESHOLD = 48;

export function swipeDirection(start: SwipePoint, end: SwipePoint): SwipeDirection | null {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dx) <= Math.abs(dy)) return null;
  return dx < 0 ? "left" : "right";
}
