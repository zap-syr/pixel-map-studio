// Top-level workspace domains shown in the top bar switcher. Showing or hiding a domain is a change here only.
export type DomainId = 'led' | 'projection';

export interface DomainConfig {
  id: DomainId;
  label: string;
  /** False while the domain is not implemented: shown as a disabled segment with the hint as tooltip. */
  enabled: boolean;
  hint?: string;
}

export const DOMAINS: ReadonlyArray<DomainConfig> = [
  { id: 'led', label: 'LED Wall', enabled: true },
  { id: 'projection', label: 'Projection', enabled: false, hint: 'Coming soon' },
];

export const DEFAULT_DOMAIN: DomainId = 'led';
