import { useContext } from 'react';
import { ScreensUiContext, type ScreensUiContextValue } from './ScreensUiContext';

export function useScreensUi(): ScreensUiContextValue {
  const ctx = useContext(ScreensUiContext);
  if (!ctx) throw new Error('useScreensUi must be used inside <ScreensUiProvider>');
  return ctx;
}
