import { loadCoverPicture } from '../../lib/coverPictures';
import { usePages } from '../../store/usePages';
import { MAX_COVER_PICTURES } from '../../types/pdf';
import Checkbox from '../ui/Checkbox';
import SegmentedControl from '../ui/SegmentedControl';
import PdfSection from './PdfSection';
import PictureSlots from './PictureSlots';

/** The cover of the project: every control keeps its place, what cannot be used is disabled. */
export default function PdfCoverSection({ revision }: { revision: unknown }) {
  const { cover, dispatch } = usePages();
  const { enabled, kind, pictures } = cover;
  const full = kind === 'full';
  const needsPicture = enabled && full && !pictures.some((p) => p.dataUrl);
  const missing = pictures.some((p) => !p.dataUrl);
  const hint = needsPicture
    ? 'Add a picture for the full page cover.'
    : missing
      ? 'A picture file is missing and is not printed. Click it to replace the file.'
      : full
        ? 'The first picture fills the whole sheet, without frame or title block. Edges may be cropped.'
        : `PNG or JPEG, up to ${MAX_COVER_PICTURES}. Arranged automatically, nothing is cropped.`;

  return (
    <PdfSection
      title="Cover"
      actions={
        <span className="text-caption text-fg-muted tabular">
          {pictures.length} of {MAX_COVER_PICTURES} pictures
        </span>
      }
    >
      <Checkbox checked={enabled} onChange={(next) => dispatch({ type: 'cover/update', patch: { enabled: next } })}>
        Add cover page
      </Checkbox>
      <SegmentedControl
        fullWidth
        aria-label="Cover page kind"
        options={[
          { value: 'title', label: 'Title and images', disabled: !enabled },
          { value: 'full', label: 'Full page image', disabled: !enabled },
        ]}
        value={kind}
        onChange={(next) => dispatch({ type: 'cover/update', patch: { kind: next } })}
      />
      <PictureSlots
        holder="cover"
        max={MAX_COVER_PICTURES}
        pictures={pictures}
        load={loadCoverPicture}
        onAdd={(added) => dispatch({ type: 'cover/addPictures', pictures: added })}
        onReplace={(id, picture) => dispatch({ type: 'cover/replacePicture', id, picture })}
        onMove={(id, step) => dispatch({ type: 'cover/movePicture', id, step })}
        onRemove={(id) => dispatch({ type: 'cover/removePicture', id })}
        revision={revision}
        disabled={!enabled}
        // As printed: cropped on a full page cover, whole otherwise
        crop={full}
        badge={full}
        // Nothing is printed from it: cover off, or not the first one on a full page cover
        dimmed={(slot) => !enabled || (full && slot > 0)}
      />
      {/* Two lines are reserved for every hint */}
      <p className={`h-8 overflow-hidden text-caption ${needsPicture || missing ? 'text-warning' : 'text-fg-subtle'}`}>
        {hint}
      </p>
    </PdfSection>
  );
}
