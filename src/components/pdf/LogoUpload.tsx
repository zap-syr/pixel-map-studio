import { useRef } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { readImageAsDataUrl } from '../../lib/imageFile';
import LogoMark from '../LogoMark';
import Button from '../ui/Button';
import StableLabel from '../ui/StableLabel';
import { unavailableClass } from '../ui/styles';
import UploadErrorMessage from './UploadErrorMessage';
import { useUploadError } from './uploadError';

/** The logo of the title block: PNG or JPEG, with a preview and a remove button. */
export default function LogoUpload({
  value,
  onChange,
  revision,
  messageUnderParent = false,
}: {
  value?: string;
  onChange: (dataUrl: string | undefined) => void;
  revision: unknown;
  /** A failed upload says so under the `relative` parent, where what follows the row must stay readable. */
  messageUnderParent?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { message, alertRef, fail, clear } = useUploadError(revision);
  return (
    <div className={`flex items-center gap-3 ${messageUnderParent ? '' : 'relative'}`}>
      <div className="flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded-control-sm border border-field-line bg-white">
        {value ? (
          <img src={value} alt="Logo preview" className="max-h-full max-w-full object-contain" />
        ) : (
          // Without an upload the title block prints the logo of the app
          <span className="flex flex-col items-center text-caption text-fg-subtle">
            <LogoMark className="size-5" />
            default
          </span>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg"
        aria-label="Logo image file"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          readImageAsDataUrl(file).then((url) => {
            clear();
            onChange(url);
          }, fail);
        }}
      />
      <Button size="sm" icon={<Upload size={16} aria-hidden />} onClick={() => inputRef.current?.click()}>
        <StableLabel label={`${value ? 'Replace' : 'Upload'} logo`} options={['Replace logo', 'Upload logo']} />
      </Button>
      <Button
        size="sm"
        icon={<Trash2 size={16} aria-hidden />}
        aria-disabled={!value}
        className={unavailableClass}
        onClick={() => value && onChange(undefined)}
      >
        Remove
      </Button>
      {message && <UploadErrorMessage ref={alertRef} message={message} />}
    </div>
  );
}
