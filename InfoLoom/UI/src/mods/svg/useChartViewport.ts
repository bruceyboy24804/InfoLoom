import { MutableRefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRem } from 'cs2/utils';
import { ChartBounds, ChartContextValue, ChartPadding, ChartPoint, ChartViewport, svgKit } from './svgKit';

// A static viewport for the game's SVG kit, ported from TransitPlanner's svg-viewport.ts (which follows
// Traffic's phase editor): the element is measured in a layout effect and on a ResizeObserver, so a
// resize never draws a stretched frame, and the conversion functions are the same ones the kit's own
// useSVGSetup produces. Zoom and pan are left out: these charts do not use them.

type PaddingInput = number | ChartPoint | ChartPadding;

export interface ChartViewportOptions {
  readonly bounds: ChartBounds;
  /** rem; a number, {x, y} or {top, right, bottom, left}. */
  readonly padding?: PaddingInput;
  /** y grows upward when true. */
  readonly inverted?: boolean;
}

const useLayoutRect = (ref: MutableRefObject<SVGSVGElement | null>): DOMRect | null => {
  const [element, setElement] = useState<SVGSVGElement | null>(null);
  useLayoutEffect(() => {
    if (ref.current !== element) setElement(ref.current);
  });
  const [rect, setRect] = useState<DOMRect | null>(null);
  const last = useRef<DOMRect | null>(null);
  const measure = useCallback(() => {
    const next = element?.getBoundingClientRect() ?? null;
    const old = last.current;
    const same = old !== null && next !== null && old.left === next.left && old.top === next.top && old.width === next.width && old.height === next.height;
    if (old === next || same) return;
    last.current = next;
    setRect(next);
  }, [element]);
  useLayoutEffect(measure);
  useEffect(() => {
    if (!element) return undefined;
    window.addEventListener('resize', measure);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      window.removeEventListener('resize', measure);
      observer.disconnect();
    };
  }, [element, measure]);
  return rect;
};

/** Lets a conversion be called as f(x, y) or f({x, y}), like the kit's createPointConversion. */
const both = (convert: (point: ChartPoint) => ChartPoint): ChartViewport['posFromPoint'] =>
  ((first: number | ChartPoint, second?: number) =>
    typeof first === 'number' ? convert({ x: first, y: second as number }) : convert(first)) as ChartViewport['posFromPoint'];

export const useChartViewport = (
  ref: MutableRefObject<SVGSVGElement | null>,
  { bounds, padding = 0, inverted = false }: ChartViewportOptions
): ChartViewport | undefined => {
  const rect = useLayoutRect(ref);
  const remScale = useRem();
  const resetViewport = useCallback(() => undefined, []);

  // Built during render, as Traffic does: an effect setting state would show one more stale frame.
  return useMemo((): ChartViewport | undefined => {
    if (!rect || !rect.width || !rect.height) return undefined;
    const rem = (value: number): number => value * remScale;
    const { width, height } = rect;
    const pad = svgKit.parsePadding(padding, rem, width, height);
    const sx = (width - (pad.left + pad.right)) / (bounds.max.x - bounds.min.x);
    const sy = (height - (pad.top + pad.bottom)) / (bounds.max.y - bounds.min.y);
    const offset = { x: rect.x, y: rect.y };

    const vx = (x: number): number => pad.left + (x - bounds.min.x) * sx;
    const vy = (y: number): number => (inverted ? height - pad.bottom - (y - bounds.min.y) * sy : pad.top + (y - bounds.min.y) * sy);
    const px = (x: number): number => (x - pad.left) / sx + bounds.min.x;
    const py = (y: number): number => (inverted ? (height - pad.bottom - y) / sy + bounds.min.y : (y - pad.top) / sy + bounds.min.y);

    const posFromMouse = (event: MouseEvent): ChartPoint => ({ x: event.clientX - offset.x, y: event.clientY - offset.y });
    const pointFromPos = both(point => ({ x: px(point.x), y: py(point.y) }));

    return {
      size: { width, height },
      bounds,
      inverted,
      padding: pad,
      rem,
      posFromPoint: both(point => ({ x: vx(point.x), y: vy(point.y) })),
      pointFromPos,
      posFromMouse,
      pointFromMouse: event => pointFromPos(posFromMouse(event)),
      scaleToViewport: both(point => ({ x: point.x * sx, y: point.y * sy })),
      scaleToPoint: both(point => ({ x: point.x / sx, y: point.y / sy })),
      resetViewport,
    };
  }, [rect?.x, rect?.y, rect?.width, rect?.height, remScale, padding, inverted, bounds, resetViewport]);
};

/** Registers the viewport with the kit's parent context, as Traffic does after building its own. */
export const useRegisterChartContext = (context: ChartContextValue): void => {
  const { registerSVGContext } = svgKit.useSVGParent();
  useMemo(() => {
    // Traffic defers the registration a frame so the provider has rendered.
    requestAnimationFrame(() => registerSVGContext(context));
    return context;
  }, [context, registerSVGContext]);
};
