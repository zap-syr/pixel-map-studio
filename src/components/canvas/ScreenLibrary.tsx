import { useMemo } from 'react';
import { useCanvases } from '../../store/useCanvases';
import { useCanvasUi } from '../../store/useCanvasUi';
import ScreenLibraryList from '../ScreenLibraryList';

/** The library of the Canvas view: a screen is added once, or removed again. */
export default function ScreenLibrary() {
  const { activeCanvas, addItem, removeItems } = useCanvases();
  const { getLibraryScroll, setLibraryScroll } = useCanvasUi();

  const itemByPattern = useMemo(() => new Map(activeCanvas.items.map((i) => [i.patternId, i.id])), [activeCanvas.items]);
  const placed = useMemo(() => new Set(itemByPattern.keys()), [itemByPattern]);

  return (
    <ScreenLibraryList
      placed={placed}
      getRow={({ id }) =>
        placed.has(id)
          ? { draggable: false, addable: false, removable: true, status: { text: 'Added' } }
          : { draggable: true, addable: true, removable: false }
      }
      target="canvas"
      completeText="Added"
      dragGroupHint="Or drag the group row onto the canvas"
      onAdd={addItem}
      onRemove={(patternId) => {
        const itemId = itemByPattern.get(patternId);
        if (itemId) removeItems([itemId]);
      }}
      getScroll={getLibraryScroll}
      setScroll={setLibraryScroll}
    />
  );
}
