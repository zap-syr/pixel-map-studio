/** Actions of the cover and the custom pages of the PDF. */
import { addPictures, movePicture, removePicture, replacePicture } from '../lib/coverPictures';
import { MAX_CUSTOM_PAGES, MAX_PAGE_PICTURES, type CustomPage, type PagePicture, type ProjectCover } from '../types/customPage';
import { MAX_COVER_PICTURES, type CoverPicture } from '../types/pdf';

export interface PagesState {
  cover: ProjectCover;
  customPages: CustomPage[];
}

export type PagesAction =
  | { type: 'cover/update'; patch: Partial<Pick<ProjectCover, 'enabled' | 'kind'>> }
  /** Pictures beyond the limit are left out. */
  | { type: 'cover/addPictures'; pictures: CoverPicture[] }
  | { type: 'cover/replacePicture'; id: string; picture: CoverPicture }
  | { type: 'cover/removePicture'; id: string }
  | { type: 'cover/movePicture'; id: string; step: -1 | 1 }
  | { type: 'pages/add'; page: CustomPage }
  | { type: 'pages/update'; pageId: string; patch: Partial<Pick<CustomPage, 'titleKind' | 'ownTitle'>> }
  /** The copy goes right after its source; it shares the picture data. */
  | { type: 'pages/duplicate'; sourceId: string; id: string }
  | { type: 'pages/addPictures'; pageId: string; pictures: PagePicture[] }
  | { type: 'pages/replacePicture'; pageId: string; pictureId: string; picture: PagePicture }
  | { type: 'pages/updatePicture'; pageId: string; pictureId: string; patch: Partial<Omit<PagePicture, 'id' | 'dataUrl'>> }
  | { type: 'pages/removePicture'; pageId: string; pictureId: string }
  | { type: 'pages/movePicture'; pageId: string; pictureId: string; step: -1 | 1 };

function mapPage<S extends PagesState>(state: S, pageId: string, change: (page: CustomPage) => CustomPage): S {
  if (!state.customPages.some((p) => p.id === pageId)) return state;
  return { ...state, customPages: state.customPages.map((p) => (p.id === pageId ? change(p) : p)) };
}

function mapPictures<S extends PagesState>(state: S, pageId: string, change: (pictures: PagePicture[]) => PagePicture[]): S {
  return mapPage(state, pageId, (page) => ({ ...page, pictures: change(page.pictures) }));
}

const withCover = <S extends PagesState>(state: S, pictures: CoverPicture[]): S => ({
  ...state,
  cover: { ...state.cover, pictures },
});

export function pagesReducer<S extends PagesState>(state: S, action: PagesAction): S {
  switch (action.type) {
    case 'cover/update':
      return { ...state, cover: { ...state.cover, ...action.patch } };
    case 'cover/addPictures':
      return withCover(state, addPictures(state.cover.pictures, action.pictures, MAX_COVER_PICTURES));
    case 'cover/replacePicture':
      return withCover(state, replacePicture(state.cover.pictures, action.id, action.picture));
    case 'cover/removePicture':
      return withCover(state, removePicture(state.cover.pictures, action.id));
    case 'cover/movePicture':
      return withCover(state, movePicture(state.cover.pictures, action.id, action.step));
    case 'pages/add':
      if (state.customPages.length >= MAX_CUSTOM_PAGES) return state;
      if (state.customPages.some((p) => p.id === action.page.id)) return state;
      return { ...state, customPages: [...state.customPages, action.page] };
    case 'pages/update':
      return mapPage(state, action.pageId, (page) => ({ ...page, ...action.patch }));
    case 'pages/duplicate': {
      const index = state.customPages.findIndex((p) => p.id === action.sourceId);
      const source = state.customPages[index];
      if (!source || state.customPages.length >= MAX_CUSTOM_PAGES) return state;
      if (state.customPages.some((p) => p.id === action.id)) return state;
      const customPages = [...state.customPages];
      customPages.splice(index + 1, 0, { ...source, id: action.id });
      return { ...state, customPages };
    }
    case 'pages/addPictures':
      return mapPictures(state, action.pageId, (list) => addPictures(list, action.pictures, MAX_PAGE_PICTURES));
    case 'pages/replacePicture':
      return mapPictures(state, action.pageId, (list) => replacePicture(list, action.pictureId, action.picture));
    case 'pages/updatePicture':
      return mapPictures(state, action.pageId, (list) =>
        list.map((p) => (p.id === action.pictureId ? { ...p, ...action.patch } : p)),
      );
    case 'pages/removePicture':
      return mapPictures(state, action.pageId, (list) => removePicture(list, action.pictureId));
    case 'pages/movePicture':
      return mapPictures(state, action.pageId, (list) => movePicture(list, action.pictureId, action.step));
  }
}
