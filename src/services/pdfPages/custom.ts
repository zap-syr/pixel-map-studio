/** A custom page: its own pictures, each with its own data (pure). */
import { getPageBlocks, getSheetTitle } from '../../lib/customPages';
import type { Units } from '../../lib/units';
import type { CustomPage, PagePicture } from '../../types/customPage';
import { getImageId } from '../pdfLayout';
import { picturesSheet, type PictureEntry } from './screens';
import type { Measure, Sheet } from './sheet';

/** Key of a picture of a page in `Sheet.hiddenBlocks`. A duplicated page shares its picture ids. */
export const hiddenKey = (pageId: string, pictureId: string): string => `${pageId}/${pictureId}`;

export function customSheet(
  measure: Measure,
  page: CustomPage,
  hasImage: (key: string) => boolean,
  units: Units,
  loading = false,
): Sheet {
  const entry = (picture: PagePicture): PictureEntry => {
    const key = getImageId('picture', picture.id);
    return {
      name: picture.name.trim() || 'Untitled',
      stats: getPageBlocks(picture, units),
      key,
      aspect: picture.width / picture.height,
      outline: true,
      wrap: true,
      ...(!hasImage(key) && { missing: loading ? 'Picture is loading' : 'Picture file is missing' }),
    };
  };
  const { hidden, ...sheet } = picturesSheet(
    measure,
    getSheetTitle(page),
    page.pictures.map(entry),
    page.pictures.length,
  );
  const hiddenBlocks = Object.fromEntries(page.pictures.map((p, i) => [hiddenKey(page.id, p.id), hidden[i] ?? 0]));
  return { ...sheet, pageId: page.id, hiddenBlocks };
}
