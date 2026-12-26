import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Copy, Download, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import {
  BUILT_IN_PANEL_PRESETS, MAX_PRESETS, MAX_PRESET_FILE_BYTES, PRESET_FILE_NAME, describeImport, formatPresetRow,
} from '../../lib/cabling/panelPresets';
import { createPanelPower } from '../../lib/cabling/defaults';
import { saveBlob } from '../../lib/exportPng';
import { nextNumberedName } from '../../lib/names';
import { panelPresetStore, usePresetsUnsaved } from '../../store/panelPresetStore';
import type { PanelPowerPreset } from '../../types/cabling';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import ListRow from '../ui/ListRow';
import { openRowMenu } from '../ui/openRowMenu';
import { unavailableClass } from '../ui/styles';

const ROW = '[data-preset-id]';

interface PresetListProps {
  /** The user's own presets. */
  presets: readonly PanelPowerPreset[];
  /** The preset the editor was left from: its row gets the focus back. */
  focusId: string | null;
  onEdit: (id: string, isNew: boolean) => void;
  /** Offers the undo of a removal. */
  offer: (message: string, undo: () => void) => void;
}

type Notice = ReturnType<typeof describeImport>;

const full: Notice = { kind: 'error', text: `The list is full: it holds ${MAX_PRESETS} presets.` };

/** The own presets, the built-in ones below them, and what is done with the list as a whole. */
export default function PresetList({ presets, focusId, onEdit, offer }: PresetListProps) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const addRef = useRef<HTMLButtonElement | null>(null);
  const importRef = useRef<HTMLButtonElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const unsaved = usePresetsUnsaved();
  // The row that gets the focus once the list shows it; '' stands for the Add button
  const pendingFocus = useRef(focusId);
  // The row the list scrolls to once it shows it, without taking the focus
  const pendingScroll = useRef<string | null>(null);

  useEffect(() => {
    const row = (id: string) => rootRef.current?.querySelector<HTMLElement>(`[data-preset-id="${CSS.escape(id)}"]`);
    const first = pendingScroll.current === null ? null : row(pendingScroll.current);
    pendingScroll.current = null;
    const list = scrollRef.current;
    // The list alone: scrollIntoView would move the window around it as well
    if (first && list) list.scrollTop += first.getBoundingClientRect().top - list.getBoundingClientRect().top;
    const id = pendingFocus.current;
    if (id === null) return;
    pendingFocus.current = null;
    if (id === '') addRef.current?.focus();
    else row(id)?.querySelector<HTMLElement>('[data-row-main]')?.focus();
  }, [presets]);

  const roomForOne = () => {
    const room = presets.length < MAX_PRESETS;
    setNotice(room ? null : full);
    return room;
  };

  const add = () => {
    if (!roomForOne()) return;
    const { preset: _, ...power } = createPanelPower();
    onEdit(panelPresetStore.add(nextNumberedName('Panel', presets.map((p) => p.name)), power), true);
  };

  const copied = (id: string | null) => {
    pendingFocus.current = id;
  };

  const remove = (preset: PanelPowerPreset, index: number) => {
    setNotice(null);
    pendingFocus.current = (presets[index + 1] ?? presets[index - 1])?.id ?? '';
    panelPresetStore.remove(preset.id);
    offer(`Deleted "${preset.name}".`, () => {
      pendingFocus.current = preset.id;
      panelPresetStore.restore(preset, index);
    });
  };

  const save = async (ids?: string[]) => {
    setNotice(null);
    try {
      const blob = new Blob([panelPresetStore.exportText(ids)], { type: 'application/json' });
      await saveBlob(blob, PRESET_FILE_NAME);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'the file could not be written';
      setNotice({ kind: 'error', text: `The presets were not exported: ${reason}` });
    }
  };

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // The same file can be chosen again
    e.target.value = '';
    if (!file) return;
    const refused = (error: string) => setNotice(describeImport(file.name, { ok: false, error }));
    if (file.size > MAX_PRESET_FILE_BYTES) return refused('it is too large for a preset file');
    let text: string;
    try {
      text = await file.text();
    } catch {
      return refused('it could not be read');
    }
    const result = panelPresetStore.importText(text);
    if (result.ok) pendingScroll.current = result.first ?? null;
    setNotice(describeImport(file.name, result));
  };

  const duplicateOwn = (id: string) => {
    if (roomForOne()) copied(panelPresetStore.duplicate(id));
  };

  // The store gives it a name of its own
  const duplicateBuiltIn = (preset: PanelPowerPreset) => {
    if (roomForOne()) copied(panelPresetStore.add(preset.name, preset.power));
  };

  const exportOff = presets.length === 0;

  return (
    <div ref={rootRef} className="flex h-full min-h-0 w-75 shrink-0 flex-col">
      <h4 className="text-body font-semibold text-fg">Panel presets</h4>
      {/* One line either way, so nothing below moves */}
      <p role="status" className={`truncate text-caption ${unsaved ? 'text-warning' : 'text-fg-subtle'}`}>
        {unsaved ? 'Not saved: lasts until the app closes.' : 'Power data per panel. Click a row to edit it.'}
      </p>
      <div className="mt-2 flex gap-2">
        <Button ref={addRef} size="sm" className="w-28" icon={<Plus size={14} aria-hidden />} onClick={add}>
          Add preset
        </Button>
        <Button
          ref={importRef}
          size="sm"
          className="w-21.5"
          icon={<Upload size={14} aria-hidden />}
          onClick={() => fileRef.current?.click()}
        >
          Import...
        </Button>
        <Button
          size="sm"
          className={`w-21.5 ${unavailableClass}`}
          aria-disabled={exportOff}
          icon={<Download size={14} aria-hidden />}
          onClick={() => !exportOff && void save()}
        >
          Export...
        </Button>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => void importFile(e)} />
      </div>

      {/* The scrollbar stands beside the column, so the rows are as wide as what is above them */}
      <div
        ref={scrollRef}
        className="scroll-stable mt-2 mr-[calc(-1*var(--scrollbar-w))] min-h-0 flex-1"
        onContextMenu={(e) => openRowMenu(e, ROW)}
      >
        {presets.length === 0 ? (
          <div className="flex flex-col items-center gap-1 px-4 py-5 text-center">
            <p className="text-body font-semibold text-fg">No panel presets yet</p>
            <p className="text-caption text-fg-subtle">
              Add one from the data sheet of your panel, or import a preset file.
            </p>
          </div>
        ) : (
          <ul aria-label="Own presets" className="flex flex-col gap-0.5">
            {presets.map((preset, index) => (
              <li key={preset.id} data-preset-id={preset.id}>
                <ListRow
                  label={preset.name}
                  meta={formatPresetRow(preset.power)}
                  onSelect={() => onEdit(preset.id, false)}
                  menuItems={[
                    {
                      type: 'item',
                      id: 'edit',
                      label: 'Edit...',
                      icon: <Pencil size={16} aria-hidden />,
                      onSelect: () => onEdit(preset.id, false),
                    },
                    {
                      type: 'item',
                      id: 'duplicate',
                      label: 'Duplicate',
                      icon: <Copy size={16} aria-hidden />,
                      onSelect: () => duplicateOwn(preset.id),
                    },
                    {
                      type: 'item',
                      id: 'export',
                      label: 'Export...',
                      icon: <Download size={16} aria-hidden />,
                      onSelect: () => void save([preset.id]),
                    },
                    {
                      type: 'item',
                      id: 'delete',
                      label: 'Delete',
                      icon: <Trash2 size={16} aria-hidden />,
                      danger: true,
                      onSelect: () => remove(preset, index),
                    },
                  ]}
                />
              </li>
            ))}
          </ul>
        )}
        <h5 className="px-2 pt-3 pb-1 text-caption font-medium text-fg-subtle">Built-in: duplicate to change</h5>
        <ul aria-label="Built-in presets" className="flex flex-col gap-0.5">
          {BUILT_IN_PANEL_PRESETS.map((preset) => (
            <li key={preset.id} data-preset-id={preset.id}>
              <ListRow
                label={preset.name}
                meta={formatPresetRow(preset.power)}
                // Nothing to open: the click shows what can be done with it
                onSelect={(e) => openRowMenu(e, ROW)}
                menuItems={[
                  {
                    type: 'item',
                    id: 'duplicate',
                    label: 'Duplicate',
                    icon: <Copy size={16} aria-hidden />,
                    onSelect: () => duplicateBuiltIn(preset),
                  },
                ]}
              />
            </li>
          ))}
        </ul>
      </div>

      <div role="status" className="shrink-0">
        {notice && (
          <div
            className={`mt-2 flex items-start gap-1 rounded-control border py-1.5 pr-1 pl-2.5 text-caption ${
              notice.kind === 'error' ? 'border-danger/40 bg-(--danger-bg) text-danger' : 'border-popover bg-raised text-fg-muted'
            }`}
          >
            <p className="scroll-stable max-h-[4lh] min-w-0 flex-1 break-words">{notice.text}</p>
            <IconButton
              label="Dismiss"
              icon={<X size={14} aria-hidden />}
              className="size-5!"
              onClick={() => {
                setNotice(null);
                // The button leaves with the notice
                importRef.current?.focus();
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
