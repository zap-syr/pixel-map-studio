/**
 * Which view is on screen, the PDF dialog included. It is outside React so that a step of the history can record it
 * and an undo can go back there.
 */
import { useSyncExternalStore } from 'react';
import { DEFAULT_DOMAIN } from '../lib/domains';
import type { AppPlace } from '../types/app';

let place: AppPlace = {
  domain: DEFAULT_DOMAIN,
  mode: 'generator',
  projectionView: 'surfaces',
  cablingMode: 'data',
  pdf: false,
  pageId: null,
};
const listeners = new Set<() => void>();

export const getPlace = (): AppPlace => place;

export function setPlace(patch: Partial<AppPlace>): void {
  // The editor of a page ends with its dialog
  const next = { ...place, ...patch, ...(patch.pdf === false && { pageId: null }) };
  if ((Object.keys(next) as (keyof AppPlace)[]).every((key) => next[key] === place[key])) return;
  place = next;
  listeners.forEach((listener) => listener());
}

/** Goes back to where a change was made; the view of the other domain stays as it is. */
export function showPlace(to: AppPlace): void {
  const { domain, mode, projectionView, cablingMode, pdf, pageId } = to;
  // Inside the dialog only its page changes: nothing moves behind it
  if (pdf && place.pdf) setPlace({ pageId });
  else if (domain !== 'led') setPlace({ domain, pdf, pageId, projectionView });
  // Data or Power is only part of where a change was made when it was made in Cabling
  else setPlace({ domain, pdf, pageId, mode, ...(mode === 'cabling' && { cablingMode }) });
}

export const usePlace = (): AppPlace =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getPlace);
