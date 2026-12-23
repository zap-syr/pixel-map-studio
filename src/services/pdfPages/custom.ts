/** A custom page: its own pictures, each with its own data (pure). */
import { getPageBlocks, getSheetTitle } from '../../lib/customPages';
import type { CustomPage, PagePicture } from '../../types/customPage';
import { getImageId } from '../pdfLayout';
import { picturesSheet, type PictureEntry } from './screens';
import type { Measure, Sheet } from './sheet';

export function customSheet(measure: Measure, page: CustomPage, hasImage: (key: string) => boolean): Sheet {
  const entry = (picture: PagePicture): PictureEntry => {
    const key = getImageId('picture', picture.id);
    return {
      name: picture.name.trim() || 'Untitled',
      stats: getPageBlocks(picture),
      key,
      aspect: picture.width / picture.height,
      outline: true,
      missing: !hasImage(key),
    };
  };
  const sheet = picturesSheet(measure, getSheetTitle(page), page.pictures.map(entry), page.pictures.length);
  return { ...sheet, pageId: page.id };
}
