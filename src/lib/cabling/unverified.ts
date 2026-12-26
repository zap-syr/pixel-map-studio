/** Figures behind a result that no manufacturer document confirms. Shown with the result and printed. */
export type Unverified =
  | 'backup-pairing'
  | 'legacy-frame-rate'
  | 'legacy-low-latency'
  | 'legacy-rectangle'
  | 'port-figure'
  | 'unit-total-approx'
  | 'unit-total-signal'
  | 'narrow-load'
  | 'panel-source'
  | 'power-factor-default'
  | 'connector-default';

export const UNVERIFIED_TEXTS: Record<Unverified, string> = {
  'backup-pairing': 'Backup port numbers are assumed, check them in the controller software.',
  'legacy-frame-rate': 'The pixels of a port at this frame rate are estimated from the 60 Hz figure.',
  'legacy-low-latency': 'The effect of low latency on this controller is not known and not counted.',
  'legacy-rectangle': 'That this controller counts the rectangle around a chain rests on secondary sources.',
  'port-figure': 'The pixels of a port of this controller are assumed.',
  'unit-total-approx': 'The pixels of a unit of this controller are a rounded figure.',
  'unit-total-signal': 'The pixels of a unit at this frame rate and bit depth are not confirmed.',
  'narrow-load':
    'A chain narrower than 128 px is counted as 128 px wide, a cautious reading of a rule that is not published in full.',
  'panel-source': 'No manufacturer source is named for the panel figures.',
  'power-factor-default': 'The power factor 0.95 is an assumed value, not from a data sheet.',
  'connector-default': 'The connector rating of 16 A is assumed, check the data sheet of the panel.',
};
