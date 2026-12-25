/** The name templates exports use now. They are settings of the desktop app: a browser keeps the usual names. */
import type { PngNaming } from '../lib/exportPng';
import { DEFAULT_PDF_NAME, DEFAULT_PNG_NAME } from '../lib/nameTemplate';
import { getDesktop } from '../lib/platform';
import { formatIsoDate } from '../services/pdfLayout';
import { appSettings } from './appSettingsStore';

export const getPngNaming = (projectName: string): PngNaming => ({
  template: getDesktop() ? appSettings.getState().pngName : DEFAULT_PNG_NAME,
  project: projectName,
  date: formatIsoDate(new Date()),
});

export const getPdfNameTemplate = (): string => (getDesktop() ? appSettings.getState().pdfName : DEFAULT_PDF_NAME);
