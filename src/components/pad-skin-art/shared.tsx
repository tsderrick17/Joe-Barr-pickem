import { useId } from "react";

/** Helpers every holiday skin's art shares: one-decimal numbers, ids for gradients, and the gradient and glow definitions. Decoration only. */

export type Point = [number, number];
export const fixed = (value: number) => value.toFixed(1);

export type Ids = (name: string) => string;
export const useIds = (): Ids => {
  const base = useId().replace(/:/g, "");
  return (name) => `${base}-${name}`;
};

export function Gradient({ id, stops, x2 = "0", y2 = "1" }: { id: string; stops: string[]; x2?: string; y2?: string }) {
  return (
    <linearGradient id={id} x1="0" x2={x2} y1="0" y2={y2}>
      {stops.map((color, index) => <stop key={index} offset={stops.length === 1 ? 0 : index / (stops.length - 1)} stopColor={color} />)}
    </linearGradient>
  );
}

export function Glow({ id, stops }: { id: string; stops: Array<[string, number]> }) {
  return (
    <radialGradient cx="50%" cy="45%" fx="40%" fy="35%" id={id} r="60%">
      {stops.map(([color, opacity], index) => <stop key={index} offset={index / (stops.length - 1)} stopColor={color} stopOpacity={opacity} />)}
    </radialGradient>
  );
}
