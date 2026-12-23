/** The pictures a project refers to: listing them, leaving their data out and putting it back (pure). */
import type { ProjectData } from '../types/project';

export type PictureOwner = Pick<ProjectData, 'cover' | 'customPages'>;

/** Data URL by picture id. A missing picture has an empty one. */
export function collectPictures({ cover, customPages }: PictureOwner): Map<string, string> {
  const pictures = new Map<string, string>();
  for (const picture of [...cover.pictures, ...customPages.flatMap((p) => p.pictures)]) {
    // Pictures that share an id share the data: one with data wins over a missing one
    if (picture.dataUrl !== '' || !pictures.has(picture.id)) pictures.set(picture.id, picture.dataUrl);
  }
  return pictures;
}

/** Pictures whose data is not there; a shared one counts once. */
export const countMissingPictures = (owner: PictureOwner): number =>
  [...collectPictures(owner).values()].filter((data) => data === '').length;

function mapPictures<T extends PictureOwner>(data: T, dataUrl: (id: string, current: string) => string): T {
  const map = <P extends { id: string; dataUrl: string }>(picture: P): P => {
    const next = dataUrl(picture.id, picture.dataUrl);
    return next === picture.dataUrl ? picture : { ...picture, dataUrl: next };
  };
  return {
    ...data,
    cover: { ...data.cover, pictures: data.cover.pictures.map(map) },
    customPages: data.customPages.map((page) => ({ ...page, pictures: page.pictures.map(map) })),
  };
}

/** The project with ids instead of picture data, as the autosave keeps it. */
export const stripPictureData = <T extends PictureOwner>(data: T): T => mapPictures(data, () => '');

/** Puts the stored data back; a picture that was not found stays missing. */
export const hydratePictures = <T extends PictureOwner>(data: T, stored: ReadonlyMap<string, string>): T =>
  mapPictures(data, (id, current) => stored.get(id) ?? current);
