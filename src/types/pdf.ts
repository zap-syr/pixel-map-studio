export interface PdfProjectMetadata {
  projectName: string;      // Project name, e.g. "Lexus Launch - Pixel Map"
  venue?: string;           // Venue, e.g. "Car Launch Event"
  drawnBy: string;          // Author of the drawing, e.g. "Aleksei Vlasov"
  date: string;             // Export/creation date (YYYY-MM-DD)
  version: string;          // Version, e.g. "1.2"
  companyName?: string;     // Company name
  companyLogoUrl?: string;  // Company logo as a data URL (uploaded as a file)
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

export interface PdfExportOptions {
  // One screen or several screens per page
  layoutMode: PdfLayoutMode;
  screensPerPage?: number;       // Screens per page for multi_per_page (2, 3 or 4)
  selectedScreenIds: string[];   // Ids of the selected screens
  selectedCanvasIds: string[];   // Ids of the selected canvases
  selectedSurfaceIds: string[];  // Ids of the selected projection surfaces
  includeDeliverySpec: boolean;  // Add the media server specification page (Disguise/Notch/HAP)
  paperSize: PdfPaperSize;       // Landscape page size
  customFrameDataUrl?: string;   // Optional user-uploaded frame (full-page image behind the content)
  frameMarginMm: number;         // Inner margin kept free of content when a custom frame is used
  deliverySpec?: DeliverySpec;   // Editable content of the last page, used when includeDeliverySpec is on
  metadata: PdfProjectMetadata;  // Metadata for the title block
}
