import { useMemo, useReducer, type ReactNode } from 'react';
import { createDefaultPattern } from '../lib/defaults';
import { PatternsContext, type PatternsContextValue } from './PatternsContext';
import { patternsReducer, type PatternsState } from './patternsReducer';

function createInitialState(): PatternsState {
  const first = createDefaultPattern();
  return { patterns: [first], activeId: first.id };
}

export function PatternsProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(patternsReducer, undefined, createInitialState);

  const value = useMemo<PatternsContextValue>(() => {
    const activePattern = state.patterns.find((p) => p.id === state.activeId) ?? state.patterns[0];
    if (!activePattern) throw new Error('Pattern list cannot be empty');

    return {
      patterns: state.patterns,
      activePattern,
      addPattern: () =>
        dispatch({
          type: 'add',
          pattern: createDefaultPattern({ screenName: `SCREEN ${state.patterns.length + 1}` }),
        }),
      duplicatePattern: (id) => {
        const source = state.patterns.find((p) => p.id === id);
        if (!source) return;
        dispatch({
          type: 'duplicate',
          sourceId: id,
          pattern: { ...source, id: crypto.randomUUID(), screenName: `${source.screenName} COPY` },
        });
      },
      removePattern: (id) => dispatch({ type: 'remove', id }),
      updatePattern: (id, patch) => dispatch({ type: 'update', id, patch }),
      selectPattern: (id) => dispatch({ type: 'select', id }),
    };
  }, [state]);

  return <PatternsContext.Provider value={value}>{children}</PatternsContext.Provider>;
}
