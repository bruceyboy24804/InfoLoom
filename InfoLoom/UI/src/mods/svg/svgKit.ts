import { getModule } from 'cs2/modding';
import type { Context, FC, ForwardRefExoticComponent, MouseEvent as ReactMouseEvent, PropsWithChildren, ReactNode, RefAttributes } from 'react';

// The game's own SVG chart kit, the one its statistics graphs use and that TransitPlanner and Traffic
// draw their charts on. Paths were taken from the readable game UI bundle; a wrong path resolves to
// undefined without any error, so this is the single place they are spelled.

export interface ChartPoint {
  readonly x: number;
  readonly y: number;
}

export interface ChartBounds {
  readonly min: ChartPoint;
  readonly max: ChartPoint;
}

export interface ChartPadding {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

type PointConversion = ((x: number, y: number) => ChartPoint) & ((point: ChartPoint) => ChartPoint);

/** What the kit expects as a viewport, once the element has a size. */
export interface ChartViewport {
  readonly size: { readonly width: number; readonly height: number };
  readonly bounds: ChartBounds;
  readonly inverted: boolean;
  readonly padding: ChartPadding;
  /** rem to pixels for this view. */
  readonly rem: (value: number) => number;
  readonly posFromPoint: PointConversion;
  readonly pointFromPos: PointConversion;
  readonly posFromMouse: (event: MouseEvent) => ChartPoint;
  readonly pointFromMouse: (event: MouseEvent) => ChartPoint;
  readonly scaleToViewport: PointConversion;
  readonly scaleToPoint: PointConversion;
  readonly resetViewport: () => void;
}

/** A mouse event as the kit hands it to handlers: the DOM event plus both coordinate spaces. */
export type ChartMouseEvent = ReactMouseEvent & { readonly point: ChartPoint; readonly position: ChartPoint };

export interface ChartInteractionHandlers {
  readonly onMouseMove?: (event: ChartMouseEvent) => void;
  readonly onMouseLeave?: (event: ChartMouseEvent) => void;
  readonly onClick?: (event: ChartMouseEvent) => void;
}

export interface ChartInteraction {
  readonly events: { readonly bindElement: (handlers: object, hitTest?: (position: ChartPoint, event: ChartMouseEvent) => boolean) => () => void };
  readonly bindings: Readonly<Record<string, (event: ReactMouseEvent) => void>>;
  readonly updateViewport: (viewport: ChartViewport | undefined) => void;
}

export interface ChartContextValue {
  readonly viewport?: ChartViewport;
  readonly events?: ChartInteraction['events'];
}

interface SvgComponentProps {
  readonly interaction: ChartInteraction;
  readonly viewport: ChartViewport | undefined;
  readonly className?: string;
  readonly style?: React.CSSProperties;
}

interface FloatingTooltipProps {
  readonly tooltip: ReactNode;
  readonly disabled?: boolean;
  readonly alwaysVisible?: boolean;
  readonly screenSpacePosition?: boolean;
}

type PaddingInput = number | ChartPoint | ChartPadding;

const SVG_ELEMENT = 'game-ui/common/svg/elements/svg.tsx';
const SVG_CONTEXT = 'game-ui/common/svg/svg-context.ts';
const SVG_INTERACTION = 'game-ui/common/svg/use-svg-interaction.tsx';
const SVG_PADDINGS = 'game-ui/common/svg/utils/parse-paddings.ts';
const SVG_PARENT = 'game-ui/common/svg/utils/svg-parent-context.tsx';
const MOUSE_TOOLTIP = 'game-ui/common/tooltip/floating-mouse-tooltip/floating-mouse-tooltip.tsx';

// Accessors, not constants: the registry may not be ready when this module is first evaluated.
export const svgKit = {
  get SVGcomponent(): ForwardRefExoticComponent<PropsWithChildren<SvgComponentProps> & RefAttributes<SVGSVGElement>> {
    return getModule(SVG_ELEMENT, 'SVGcomponent');
  },
  get SVGContext(): Context<ChartContextValue> {
    return getModule(SVG_CONTEXT, 'SVGContext');
  },
  get useSVGInteraction(): (handlers: ChartInteractionHandlers) => ChartInteraction {
    return getModule(SVG_INTERACTION, 'useSVGInteraction');
  },
  get parsePadding(): (padding: PaddingInput, rem: (value: number) => number, width: number, height: number) => ChartPadding {
    return getModule(SVG_PADDINGS, 'parsePadding');
  },
  get useSVGParent(): () => { readonly registerSVGContext: (context: ChartContextValue) => void } {
    return getModule(SVG_PARENT, 'useSVGParent');
  },
  /** A tooltip that follows the cursor, the one to use over SVG content. */
  get FloatingMouseTooltip(): FC<FloatingTooltipProps> {
    return getModule(MOUSE_TOOLTIP, 'FloatingMouseTooltip');
  },
};
