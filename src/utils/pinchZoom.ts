type Point = { x: number; y: number };

export function pinchZoom(start: Point[], current: Point[], pan: Point, zoom: number, min: number, max: number) {
  const distance = ([a, b]: Point[]) => Math.hypot(b.x - a.x, b.y - a.y);
  const center = ([a, b]: Point[]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const origin = center(start);
  const target = center(current);
  const next = Math.min(max, Math.max(min, zoom * distance(current) / Math.max(1, distance(start))));
  return {
    zoom: next,
    pan: {
      x: target.x - (origin.x - pan.x) * next / zoom,
      y: target.y - (origin.y - pan.y) * next / zoom,
    },
  };
}
