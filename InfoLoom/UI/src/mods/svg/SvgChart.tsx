import React, { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChartBounds, ChartMouseEvent, ChartPoint, ChartViewport, svgKit } from './svgKit';
import { useChartViewport, useRegisterChartContext } from './useChartViewport';

// One SVG chart on the game's SVG kit, composed the way TransitPlanner's line map is: the viewport is
// measured from the element, the kit's interaction object hands back the pointer position, and a
// tooltip that follows the cursor shows what is under it. The game does not hit-test inside an svg,
// so every target is found from the pointer's position by the caller's hitTest.

const UNIT_BOUNDS: ChartBounds = { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } };

export interface SvgChartProps<Hit> {
  readonly className?: string;
  /** Height in rem. The kit needs a definite height before it can give the chart a size. */
  readonly heightRem: number;
  /** Draws in pixels of the viewport (0, 0 is the top left). */
  readonly render: (viewport: ChartViewport) => ReactNode;
  /** What is under the pointer; positions are in pixels of the viewport. */
  readonly hitTest?: (position: ChartPoint, viewport: ChartViewport) => Hit | null;
  readonly tooltip?: (hit: Hit) => ReactNode;
}

const sameHit = <Hit,>(a: Hit | null, b: Hit | null): boolean => a === b || (a !== null && b !== null && JSON.stringify(a) === JSON.stringify(b));

export const SvgChart = <Hit,>({ className, heightRem, render, hitTest, tooltip }: SvgChartProps<Hit>): JSX.Element => {
  const { SVGcomponent, SVGContext, FloatingMouseTooltip } = svgKit;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const viewport = useChartViewport(svgRef, { bounds: UNIT_BOUNDS, padding: 0, inverted: false });
  const [hover, setHover] = useState<Hit | null>(null);

  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const hitTestRef = useRef(hitTest);
  hitTestRef.current = hitTest;

  const onMouseMove = useCallback((event: ChartMouseEvent) => {
    const current = viewportRef.current;
    const test = hitTestRef.current;
    if (!current || !test) return;
    const next = test(event.position, current);
    setHover(previous => (sameHit(previous, next) ? previous : next));
  }, []);
  const onMouseLeave = useCallback(() => setHover(null), []);

  const interaction = svgKit.useSVGInteraction({ onMouseMove, onMouseLeave });
  // The kit converts mouse events through the viewport it was last given; without this the handlers
  // never fire (it returns early on a missing viewport).
  useEffect(() => {
    interaction.updateViewport(viewport);
  }, [interaction, viewport]);
  const context = useMemo(() => ({ viewport, events: interaction.events }), [viewport, interaction]);
  useRegisterChartContext(context);

  return (
    <>
      <FloatingMouseTooltip
        screenSpacePosition
        alwaysVisible
        disabled={hover === null || !tooltip}
        tooltip={hover !== null && tooltip ? tooltip(hover) : null}
      />
      <SVGContext.Provider value={context}>
        <SVGcomponent
          ref={svgRef}
          interaction={interaction}
          viewport={viewport}
          className={className}
          style={{ width: '100%', height: `${heightRem}rem`, flex: `0 0 ${heightRem}rem` }}
        >
          {viewport && render(viewport)}
        </SVGcomponent>
      </SVGContext.Provider>
    </>
  );
};
