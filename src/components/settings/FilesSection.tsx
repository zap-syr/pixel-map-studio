import { useEffect, useId, useState } from 'react';
import { formatResolution } from '../../lib/calc';
import { pngBaseName } from '../../lib/exportPng';
import { resetFolders } from '../../lib/folderReset';
import { DEFAULT_PDF_NAME, DEFAULT_PNG_NAME, PDF_FIELDS, PNG_FIELDS } from '../../lib/nameTemplate';
import { pdfFileName } from '../../services/pdfLayout';
import { loadPdfSettings } from '../../services/pdfSettings';
import { appSettings, useAppSettings } from '../../store/appSettingsStore';
import { usePatterns } from '../../store/usePatterns';
import { useProject } from '../../store/useProject';
import type { DesktopBridge, FolderKind, FolderRequest, FoldersState } from '../../types/desktop';
import Button from '../ui/Button';
import { labelClass, unavailableClass } from '../ui/styles';
import Tooltip from '../ui/Tooltip';
import SectionFrame from './SectionFrame';
import TemplateField from './TemplateField';

const NO_FOLDERS: FoldersState = { project: null, export: null, gone: [] };

interface FolderFieldProps {
  label: string;
  path: string | null;
  /** The folder is set and cannot be reached: it stays set, and the field says so. */
  gone: boolean;
  onChoose: () => void;
  onClear: () => void;
}

/** A folder can only be chosen with the dialog of the system, so the field just shows it. */
function FolderField({ label, path, gone, onChoose, onClear }: FolderFieldProps) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="flex flex-col gap-0.5">
      <span id={labelId} className={labelClass}>
        {label}
      </span>
      <div className="flex gap-2">
        {/* The message sits inside the field, as those of the number fields do: nothing moves */}
        <div
          className={`flex h-control w-103 items-center gap-2 rounded-control border bg-field px-2.5 text-body ${
            gone ? 'border-warning' : 'border-field-line'
          }`}
        >
          <Tooltip content={path ?? ''} onlyWhenTruncated className="min-w-0 flex-1">
            {path === null ? (
              <span className="block w-full truncate text-fg-subtle">Last used folder</span>
            ) : (
              // Right to left, so that a long path is cut at its start and its end stays visible
              <span dir="rtl" className="block w-full truncate text-left text-fg">
                <bdi dir="ltr">{path}</bdi>
              </span>
            )}
          </Tooltip>
          {gone && (
            <span role="status" className="shrink-0 text-caption font-medium text-warning">
              This folder is not available now
            </span>
          )}
        </div>
        <Button size="sm" className="h-control! w-21" onClick={onChoose}>
          Choose...
        </Button>
        <Button
          size="sm"
          className={`h-control! w-29.5 ${unavailableClass}`}
          aria-disabled={path === null}
          onClick={() => path !== null && onClear()}
        >
          Use last folder
        </Button>
      </div>
    </div>
  );
}

/** Desktop only: a browser downloads files, so there are no folders to set there. */
export default function FilesSection({ desktop }: { desktop: DesktopBridge }) {
  const { pngName, pdfName } = useAppSettings();
  const { activePattern } = usePatterns();
  const { projectName } = useProject();
  // Null until the desktop has said what is set
  const [known, setFolders] = useState<FoldersState | null>(null);
  const folders = known ?? NO_FOLDERS;
  const [{ metadata }] = useState(() => loadPdfSettings());

  const ask = async (request: FolderRequest) => setFolders(await desktop.folders(request));
  useEffect(() => {
    void desktop.folders({ action: 'get' }).then(setFolders);
  }, [desktop]);

  const folder = (label: string, kind: FolderKind) => (
    <FolderField
      label={label}
      path={folders[kind]}
      gone={folders.gone.includes(kind)}
      onChoose={() => void ask({ action: 'choose', kind })}
      onClear={() => void ask({ action: 'clear', kind })}
    />
  );

  const reset = async () => {
    const before = { pngName, pdfName };
    // A reset of the names alone must not bring back folders that an earlier one forgot
    const { state, hadFolders } = await resetFolders(desktop.folders, known);
    setFolders(state);
    appSettings.update({ pngName: DEFAULT_PNG_NAME, pdfName: DEFAULT_PDF_NAME });
    return () => {
      if (hadFolders) void ask({ action: 'restore' });
      appSettings.update(before);
    };
  };

  const pngExample = (template: string) =>
    `${pngBaseName(activePattern.screenName, 'pattern', formatResolution(activePattern), {
      template,
      project: projectName,
      // Today: what is stored of the date is never read back
      date: metadata.date,
    })}.png`;
  const pdfExample = (template: string) => pdfFileName({ ...metadata, projectName }, template);

  return (
    <SectionFrame
      title="Files"
      values={[folders.project, folders.export, pngName, pdfName]}
      isDefault={!folders.project && !folders.export && pngName === DEFAULT_PNG_NAME && pdfName === DEFAULT_PDF_NAME}
      onReset={reset}
      message="Files is back to the defaults."
    >
      <p className="text-caption text-fg-muted">The save and export dialogs open in these folders. They still ask before writing.</p>
      <div className="mt-3 flex flex-col gap-2">
        {folder('Project folder', 'project')}
        {folder('Export folder', 'export')}
      </div>
      <div className="mt-6.5 flex flex-col gap-5">
        <TemplateField
          label="PNG name (screens and canvases)"
          value={pngName}
          fields={PNG_FIELDS}
          onChange={(name) => appSettings.update({ pngName: name })}
          example={pngExample}
        />
        <TemplateField
          label="PDF name"
          value={pdfName}
          fields={PDF_FIELDS}
          onChange={(name) => appSettings.update({ pdfName: name })}
          example={pdfExample}
        />
      </div>
      <p className="mt-5 text-caption text-fg-subtle">Projection and output PNGs keep their own names.</p>
    </SectionFrame>
  );
}
