/** Konva nodes of one slice on the output stage; all rectangles are in stage px. */
import type { ReactNode } from 'react';
import Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import { Group, Image as KonvaImage, Rect as KonvaRect, Text } from 'react-konva';
import { getTotalResolution } from '../../lib/calc';
import type { CanvasColors } from '../../lib/canvasColors';
import { getScreenTopSide, type PlacedSlice } from '../../lib/outputMap/geometry';
import { THEMES } from '../../lib/themes';
import type { Rect } from '../../types/canvas';

const TOP_BAR = 4;
const TOP_FONT = 11;
const NAME_FONT = 12;
const DETAILS_FONT = 11;
const nameMeter = new Konva.Text({ fontSize: NAME_FONT, fontStyle: 'bold' });
const detailsMeter = new Konva.Text({ fontSize: DETAILS_FONT });
const topMeter = new Konva.Text({ fontSize: TOP_FONT });

/**
 * The bar on the side where the screen's top is now, with its name where there is room. The dark edge and plate
 * keep both readable on a white or yellow screen.
 */
function ScreenTop({ rotation, width, height, colors }: { rotation: PlacedSlice['slice']['rotation']; width: number; height: number; colors: CanvasColors }) {
  const side = getScreenTopSide(rotation);
  const flat = side === 'top' || side === 'bottom';
  const length = flat ? width : height;
  if (width < 16 || height < 16) return null;
  const bar = {
    top: { x: 2, y: 2, width: width - 4, height: TOP_BAR },
    bottom: { x: 2, y: height - 2 - TOP_BAR, width: width - 4, height: TOP_BAR },
    left: { x: 2, y: 2, width: TOP_BAR, height: height - 4 },
    right: { x: width - 2 - TOP_BAR, y: 2, width: TOP_BAR, height: height - 4 },
  }[side];
  const inset = 4 + TOP_BAR;
  const text = {
    top: { x: 0, y: inset, rotation: 0 },
    bottom: { x: 0, y: height - inset - TOP_FONT, rotation: 0 },
    left: { x: inset, y: height, rotation: -90 },
    right: { x: width - inset, y: 0, rotation: 90 },
  }[side];
  const plate = Math.ceil(topMeter.measureSize('screen top').width) + 9;
  return (
    <>
      <KonvaRect {...bar} fill={colors.outline} stroke={colors.labelBackground} strokeWidth={1} />
      {length >= 72 && (flat ? height : width) >= 72 && (
        // Turned as a whole, so the plate stays behind its text on every side
        <Group {...text}>
          <KonvaRect x={(length - plate) / 2} y={-2} width={plate} height={TOP_FONT + 4} fill={colors.labelBackground} cornerRadius={4} />
          <Text width={length} align="center" text="screen top" fontSize={TOP_FONT} fill={colors.outline} perfectDrawEnabled={false} />
        </Group>
      )}
    </>
  );
}

/** Stripes over what must not be: outside an output, or two slices on each other. */
export function HatchRect({ rect, hatch, colors }: { rect: Rect; hatch: HTMLImageElement; colors: CanvasColors }) {
  return <KonvaRect {...rect} fillPatternImage={hatch} stroke={colors.error} strokeWidth={1.5} opacity={0.85} />;
}

interface SliceShapeProps {
  placed: PlacedSlice;
  /** The pattern of its screen as it is drawn; null when it cannot be. */
  texture: HTMLCanvasElement | null;
  /** Where the slice is on the stage. */
  rect: Rect;
  /** Parts outside the output, on the stage. */
  outside: readonly Rect[];
  showTop: boolean;
  opacity?: number;
  colors: CanvasColors;
  hatch: HTMLImageElement;
  onMouseDown: (e: KonvaEventObject<MouseEvent>) => void;
  onContextMenu: (e: KonvaEventObject<PointerEvent>) => void;
}

export function SliceShape({ placed, texture, rect, outside, showTop, opacity = 1, colors, hatch, onMouseDown, onContextMenu }: SliceShapeProps) {
  const { slice, pattern, source } = placed;
  const turned = slice.rotation === 90 || slice.rotation === 270;
  // The texture of a large screen is smaller than the screen
  const ratio = texture ? texture.width / getTotalResolution(pattern).width : 1;
  const offset = {
    0: { x: 0, y: 0 },
    90: { x: rect.width, y: 0 },
    180: { x: rect.width, y: rect.height },
    270: { x: 0, y: rect.height },
  }[slice.rotation];
  const theme = THEMES[pattern.colorTheme].main;

  return (
    <Group
      x={rect.x}
      y={rect.y}
      opacity={opacity}
      onMouseDown={onMouseDown}
      onContextMenu={onContextMenu}
      onMouseEnter={(e) => {
        const container = e.target.getStage()?.container();
        if (container) container.style.cursor = 'move';
      }}
      onMouseLeave={(e) => {
        const container = e.target.getStage()?.container();
        if (container) container.style.cursor = 'default';
      }}
    >
      {texture ? (
        <KonvaImage
          image={texture}
          crop={{ x: source.x * ratio, y: source.y * ratio, width: source.width * ratio, height: source.height * ratio }}
          {...offset}
          width={turned ? rect.height : rect.width}
          height={turned ? rect.width : rect.height}
          rotation={slice.rotation}
          perfectDrawEnabled={false}
        />
      ) : (
        <KonvaRect width={rect.width} height={rect.height} fill={theme} opacity={0.3} />
      )}
      <KonvaRect width={rect.width} height={rect.height} stroke={theme} strokeWidth={1.5} listening={false} />
      {outside.map((part) => (
        <HatchRect
          key={`${part.x},${part.y}`}
          rect={{ x: part.x - rect.x, y: part.y - rect.y, width: part.width, height: part.height }}
          hatch={hatch}
          colors={colors}
        />
      ))}
      {showTop && <ScreenTop rotation={slice.rotation} width={rect.width} height={rect.height} colors={colors} />}
    </Group>
  );
}

interface SliceLabelProps {
  rect: Rect;
  name: string;
  /** The second line, the longest first: the first that fits is shown. */
  details: readonly string[];
  colors: CanvasColors;
}

/** Name and place of a slice in its middle; less of it the smaller the slice is. */
export function SliceLabel({ rect, name, details, colors }: SliceLabelProps): ReactNode {
  const nameWidth = Math.ceil(nameMeter.measureSize(name).width) + 1;
  const small = rect.width < nameWidth + 16 || rect.height < 48;
  const padding = small ? { x: 4, y: 2 } : { x: 8, y: 3 };
  const room = rect.width - 4 - padding.x * 2;
  if (room < 20 || rect.height < 20) return null;
  const line =
    rect.height < 40
      ? undefined
      : details.map((text) => ({ text, width: Math.ceil(detailsMeter.measureSize(text).width) + 1 })).find((d) => d.width <= room);
  const inner = Math.min(room, Math.max(nameWidth, line?.width ?? 0));
  const width = inner + padding.x * 2;
  const height = 16 + (line ? 14 : 0) + padding.y * 2;

  return (
    <Group x={rect.x + (rect.width - width) / 2} y={rect.y + (rect.height - height) / 2}>
      <KonvaRect width={width} height={height} fill={colors.labelBackground} cornerRadius={6} />
      <Text
        x={padding.x}
        y={padding.y}
        width={inner}
        height={16}
        align="center"
        verticalAlign="middle"
        wrap="none"
        ellipsis
        text={name}
        fontSize={NAME_FONT}
        fontStyle="bold"
        fill={colors.outline}
        perfectDrawEnabled={false}
      />
      {line && (
        <Text
          x={padding.x}
          y={padding.y + 16}
          width={inner}
          height={14}
          align="center"
          verticalAlign="middle"
          wrap="none"
          text={line.text}
          fontSize={DETAILS_FONT}
          fill={colors.caption}
          perfectDrawEnabled={false}
        />
      )}
    </Group>
  );
}
