/** The paper sizes, as the export dialog and the settings offer them. */
import type { PdfSettings } from '../../services/pdfSettings';
import type { Segment } from '../ui/SegmentedControl';

export const PAPER_CHOICES: ReadonlyArray<Segment<PdfSettings['paperSize']>> = [
  { value: 'A4', label: 'A4' },
  { value: 'A3', label: 'A3' },
];
