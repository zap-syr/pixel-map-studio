import type { Units } from '../lib/units';

/** Longest notice that is stored and printed. */
export const NOTICE_MAX_LENGTH = 300;

/** Most pictures of a title cover. */
export const MAX_COVER_PICTURES = 4;

export interface PdfProjectMetadata {
  projectName: string;      // Project name, e.g. "Product Launch"
  client: string;           // Client, printed with the venue
  venue?: string;           // Venue, e.g. "Expo Hall"
  drawnBy: string;          // Author of the drawing
  date: string;             // Export/creation date (YYYY-MM-DD)
  version: string;          // Version, e.g. "1.2"
  companyName?: string;     // Company name
  companyLogoUrl?: string;  // Company logo as a data URL (uploaded as a file)
  notice: string;           // Notice of the title block, "{company}" stands for the company name
}

// Editable content of the "File Delivery Specification" page
export interface DeliverySpecField {
  id: string;
  label: string;                 // e.g. "Media Server", "Codec"
  value: string;                 // e.g. "Disguise", "HAP"
  url?: string;                  // Optional download link (rendered under the value)
  enabled: boolean;              // Only enabled fields go into the PDF
}

export interface DeliverySpec {
  fields: DeliverySpecField[];   // Ordered list, the user can add, remove and toggle fields
  namingEnabled: boolean;        // Naming structure and example block
  namingStructure: string;       // e.g. '"delivery"_"videoTitle"_"screenName"_version".mov'
  namingExample: string;         // e.g. "101_Intro_ScreenName_v001.mov"
  commentsEnabled: boolean;
  comments: string;              // Free multi-line text
}

/** How the selected screens are placed; every selected canvas and surface always gets a page of its own. */
export type PdfLayoutMode = 'single_per_page' | 'multi_per_page';
export type PdfPaperSize = 'A4' | 'A3';

/** `title`: project title with pictures. `full`: one picture over the whole sheet. */
export type PdfCoverKind = 'title' | 'full';

/** A cover picture, already scaled to print size. */
export interface CoverPicture {
  id: string;
  /** Empty when the picture could not be found in the storage. */
  dataUrl: string;
  width: number;
  height: number;
}

export interface PdfExportOptions {
  // One screen or several screens per page
  layoutMode: PdfLayoutMode;
  screensPerPage?: number;       // Screens per page for multi_per_page (2, 3 or 4)
  selectedScreenIds: string[];   // Ids of the selected screens
  selectedCanvasIds: string[];   // Ids of the selected canvases
  selectedCablingIds: string[];   // Selected cabling plans, "screen id|mode"
  selectedOutputMapIds: string[]; // Ids of the selected output maps
  selectedSurfaceIds: string[];  // Ids of the selected projection surfaces
  selectedPageIds: string[];     // Ids of the selected custom pages
  includeCover: boolean;         // Add a cover as the first page
  coverKind: PdfCoverKind;
  coverPictures: readonly CoverPicture[];
  picturesLoading?: boolean;     // The stored pictures are still being read: no download yet
  includeDeliverySpec: boolean;  // Add the media server specification page (Disguise/Notch/HAP)
  paperSize: PdfPaperSize;       // Landscape page size
  deliverySpec?: DeliverySpec;   // Editable content of the last page, used when includeDeliverySpec is on
  linkText: string;              // Text of the test pictures download link on the specification page
  linkUrl: string;               // Its address; only an http(s) address is printed
  metadata: PdfProjectMetadata;  // Metadata for the title block
  units: Units;                  // Lengths and weights as printed: the setting of this computer
}
