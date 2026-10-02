import NumberField from './NumberField';

interface OffsetInputsProps {
  /** Current TL offset of the screen (relative to the top-left of the canvas bounds). */
  offsetX: number;
  offsetY: number;
  onChange: (offsetX: number, offsetY: number) => void;
}

/** Inline editable "TL: [x] , [y]": typing valid numbers moves the screen immediately. */
export default function OffsetInputs({ offsetX, offsetY, onChange }: OffsetInputsProps) {
  return (
    <div className="flex items-center gap-1">
      <span className="font-semibold">TL:</span>
      <div className="w-16">
        <NumberField compact label="Offset X" min={null} value={offsetX} onChange={(x) => onChange(x, offsetY)} />
      </div>
      <span>,</span>
      <div className="w-16">
        <NumberField compact label="Offset Y" min={null} value={offsetY} onChange={(y) => onChange(offsetX, y)} />
      </div>
    </div>
  );
}
