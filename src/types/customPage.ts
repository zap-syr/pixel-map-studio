import type { CoverPicture, PdfCoverKind } from './pdf';

/** Most pictures of one custom page. */
export const MAX_PAGE_PICTURES = 4;
/** Most custom pages of a project. */
export const MAX_CUSTOM_PAGES = 200;
export const PAGE_LIMIT_MESSAGE = `A project holds up to ${MAX_CUSTOM_PAGES} custom pages.`;

export type SheetTitleKind = 'pattern' | 'mask' | 'own';

export type BasedOnKind = 'screen' | 'canvas' | 'surface';

/** The screen, canvas or surface the data of a picture was filled from. It may be gone meanwhile. */
export interface BasedOn {
  kind: BasedOnKind;
  id: string;
}

/** A W x H value; a half that is not filled in is null, and then nothing of the pair is printed. */
export interface NumberPair {
  w: number | null;
  h: number | null;
}

export interface OwnField {
  id: string;
  name: string;
  value: string;
}

export interface PagePicture {
  /** Identity of the picture data: a replaced file gets a new id, a duplicated page shares it. */
  id: string;
  name: string;
  fileName: string;
  /** Size of the original file in px; this is the printed resolution. */
  width: number;
  height: number;
  /** The picture scaled to print size; empty when it could not be found in the storage. */
  dataUrl: string;
  basedOn: BasedOn | null;
  /** Size in meters. */
  size: NumberPair;
  /** Panel size in mm. */
  panelSize: NumberPair;
  /** Panel resolution in px. */
  panelRes: NumberPair;
  /** What "Based on" last wrote into the three pairs: a pair still equal to it was not typed by the user. */
  filled: Record<'size' | 'panelSize' | 'panelRes', NumberPair>;
  fields: OwnField[];
}

export interface CustomPage {
  id: string;
  titleKind: SheetTitleKind;
  /** The sheet title while `titleKind` is "own". */
  ownTitle: string;
  pictures: PagePicture[];
}

/** The cover of the PDF, saved with the project. */
export interface ProjectCover {
  enabled: boolean;
  kind: PdfCoverKind;
  pictures: CoverPicture[];
}
