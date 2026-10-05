import type { DeliverySpec, DeliverySpecField } from '../types/pdf';

/** Title of the last PDF page. */
export const DELIVERY_SPEC_TITLE = 'File Delivery Specification';

function field(id: string, label: string, value: string, url?: string): DeliverySpecField {
  return { id, label, value, url, enabled: true };
}

/** Default content of the File Delivery Specification page; everything can be edited in the export dialog. */
export function createDefaultDeliverySpec(): DeliverySpec {
  return {
    fields: [
      field('media-server', 'Media Server', 'Disguise'),
      field('format', 'Format', 'Quicktime'),
      field('codec-hap', 'Codec', 'HAP', 'https://github.com/disguise-one/hap-encoder-adobe-cc/releases'),
      field('codec-notch', 'Codec', 'Notch LC', 'https://notchlc.notch.one/#download'),
      field('quality', 'Quality', '100%'),
      field('par', 'Pixel aspect ratio', 'Square Pixels (1:1)'),
      field('fps', 'FPS', '25'),
      field('audio-format', 'Audio File format', 'WAV'),
      field('sample-rate', 'Sample Rate', '44100 Hz'),
      field('still-format', 'Still Frame Format', 'PNG'),
    ],
    namingEnabled: true,
    namingStructure: '"delivery"_"videoTitle"_"screenName"_version".mov',
    namingExample: '101_Intro_ScreenName_v001.mov',
    commentsEnabled: true,
    comments:
      'Media servers rely on file names to understand and manage updates on the content.\n' +
      'Please make sure the file name is consistent and use the version tag at the end of the file.\n' +
      'Example: 101_Intro_ScreenName_v002.mov',
  };
}

/** A new empty field for the editor. */
export function createDeliverySpecField(label: string, id: string): DeliverySpecField {
  return { id, label, value: '', enabled: true };
}
