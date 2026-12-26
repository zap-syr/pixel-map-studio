/**
 * Names of exported files from a template with fields, such as "Grid-{name}-{size}" (pure). The default templates
 * give the names the app has always used. Values arrive already made safe for a file name.
 */

export const PNG_FIELDS = ['name', 'size', 'project', 'date'] as const;
export const PDF_FIELDS = ['project', 'version', 'company', 'date'] as const;

export type PngField = (typeof PNG_FIELDS)[number];
export type PdfField = (typeof PDF_FIELDS)[number];

export const DEFAULT_PNG_NAME = 'Grid-{name}-{size}';
export const DEFAULT_PDF_NAME = 'ScreenMap-{project}-v{version}';

export const MAX_TEMPLATE_LENGTH = 100;
/** A filled name stays clear of the limits of the file systems. */
const MAX_NAME_LENGTH = 200;

const FIELD = /\{([^{}]*)\}/g;
// Characters Windows does not allow in names (control characters among them), and the separators of both systems
const BAD_CHARS = /[/\\:*?"<>|\p{Cc}]/u;
/** Device names of Windows: they cannot be files, with or without an extension. */
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
/** Windows drops them at the end, and a dot at the start hides the file. */
const EDGES = /^[. ]+|[. ]+$/g;

const listed = (fields: readonly string[]): string => {
  const names = fields.map((field) => `{${field}}`);
  return `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;
};

/** Why a template cannot be used, null when it can. */
export function templateError(template: string, fields: readonly string[]): string | null {
  if (template.replace(EDGES, '') === '') return 'Enter a name.';
  if (template.length > MAX_TEMPLATE_LENGTH) return `A name cannot be longer than ${MAX_TEMPLATE_LENGTH} characters.`;
  if (BAD_CHARS.test(template)) return 'A file name cannot contain / \\ : * ? " < > |';
  const unknown = [...template.matchAll(FIELD)].find((match) => !fields.includes(match[1]!));
  if (unknown) return `Unknown field ${unknown[0]}. Use ${listed(fields)}.`;
  if (/[{}]/.test(template.replace(FIELD, ''))) return `"{" and "}" are only for fields. Use ${listed(fields)}.`;
  if (RESERVED.test(template.replace(EDGES, ''))) return `Windows does not allow a file named "${template}".`;
  return null;
}

/** What an edit of a template comes to: the text typed where it can be used, else the one that was in use. */
export const usableTemplate = (draft: string | null, inUse: string, fields: readonly string[]): string =>
  draft !== null && templateError(draft, fields) === null ? draft : inUse;

/** A pair of brackets with nothing but fields and separators in it. */
const BRACKETED = /[([](?:[-_ .,+]*\{[^{}]*\})+[-_ .,+]*[)\]]/g;
/** What a template is made of: a field, a run of separators, a bracket, or a word of its own text. */
const TOKEN = /\{([^{}]*)\}|([-_ .,+]+)|([()[\]])|([^-_ .,+()[\]{}]+|[{}])/g;
/** The "v" written as a word before the version, with whatever parts the two. */
const VERSION_LABEL = /(?<=^|[-_ .,+()[\]}])v[-_ .,+]*(?=\{version\})/gi;

/**
 * `template` with its values in place. An empty one leaves nothing behind: of the separators around it one stays
 * between what is left, none at an end, and brackets that held only empty fields go. So does the "v" written
 * before an empty version. Only the template is read for all this, never a value.
 */
function substitute(template: string, values: ReadonlyMap<string, string>): string {
  // "{}" stands for what has gone already
  const isEmpty = (key: string) => key === '' || values.get(key) === '';
  let bare = isEmpty('version') ? template.replace(VERSION_LABEL, '') : template;
  // Again, as brackets can sit in brackets
  for (let before = ''; before !== bare; ) {
    before = bare;
    bare = bare.replace(BRACKETED, (group) =>
      [...group.matchAll(FIELD)].every((field) => isEmpty(field[1]!)) ? '{}' : group,
    );
  }
  const done: string[] = [];
  let separator = '';
  /** A field vanished since the last text. */
  let gap = false;
  for (const [token, key, separators] of bare.matchAll(TOKEN)) {
    if (separators !== undefined) {
      if (!gap) separator += separators;
      else separator ||= separators;
    } else if (key !== undefined && isEmpty(key)) {
      gap = true;
    } else {
      // Where something vanished, no separator stays at an end or against a bracket
      const atEdge = gap && (done.length === 0 || /^[([]$/.test(done.at(-1)!) || /^[)\]]$/.test(token));
      if (separator && !atEdge) done.push(separator);
      done.push(key === undefined ? token : (values.get(key) ?? token));
      separator = '';
      gap = false;
    }
  }
  if (!gap) done.push(separator);
  return done.join('');
}

/** The file name without its extension. A field the values do not have stays as it is. */
export function fillTemplate<F extends string>(template: string, values: Readonly<Record<F, string>>): string {
  // Of the template only: a value keeps what the app has always kept of it
  const filled = substitute(template.replace(EDGES, ''), new Map(Object.entries<string>(values)));
  const name = Array.from(filled).slice(0, MAX_NAME_LENGTH).join('');
  if (!name) return 'file';
  return RESERVED.test(name) ? `_${name}` : name;
}

/** `template` with `{field}` put in place of the selection, and where the cursor then stands. */
export function insertField(template: string, field: string, start: number, end: number): { text: string; cursor: number } {
  const token = `{${field}}`;
  return { text: template.slice(0, start) + token + template.slice(end), cursor: start + token.length };
}
