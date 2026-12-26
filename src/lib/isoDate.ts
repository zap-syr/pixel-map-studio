/**
 * The date of documents and export names (pure). A module of its own: the export names need it on the first load,
 * and the layout of the PDF, with all that it draws from, does not.
 */
const pad = (n: number): string => String(n).padStart(2, '0');

export const formatIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
