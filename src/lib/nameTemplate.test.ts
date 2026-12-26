import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PDF_NAME,
  DEFAULT_PNG_NAME,
  MAX_TEMPLATE_LENGTH,
  PDF_FIELDS,
  PNG_FIELDS,
  fillTemplate,
  insertField,
  templateError,
  usableTemplate,
} from './nameTemplate';

describe('usableTemplate', () => {
  it('is the typed text only where it can be used, else the one in use', () => {
    const come = (draft: string | null) => usableTemplate(draft, 'Grid-{name}', PNG_FIELDS);
    expect(come('{name}-{date}')).toBe('{name}-{date}');
    for (const draft of [null, '', 'Grid-{', '{projekt}', 'a/b']) expect(come(draft)).toBe('Grid-{name}');
  });
});

describe('templateError', () => {
  it('accepts the default templates', () => {
    expect(templateError(DEFAULT_PNG_NAME, PNG_FIELDS)).toBeNull();
    expect(templateError(DEFAULT_PDF_NAME, PDF_FIELDS)).toBeNull();
  });

  it('refuses characters a file name cannot have', () => {
    for (const char of ['/', '\\', ':', '*', '?', '"', '<', '>', '|', '\t']) {
      expect(templateError(`Grid${char}{name}`, PNG_FIELDS)).toBe('A file name cannot contain / \\ : * ? " < > |');
    }
  });

  it('names an unknown field and the known ones', () => {
    expect(templateError('ScreenMap-{projekt}', PDF_FIELDS)).toBe(
      'Unknown field {projekt}. Use {project}, {version}, {company} or {date}.',
    );
    // A field of the other kind is unknown too
    expect(templateError('{size}', PDF_FIELDS)).toMatch(/^Unknown field \{size\}/);
  });

  it('refuses a brace that is no field', () => {
    expect(templateError('Grid-{name', PNG_FIELDS)).toMatch(/only for fields/);
    expect(templateError('Grid-name}', PNG_FIELDS)).toMatch(/only for fields/);
  });

  it('refuses nothing to name a file by, a device name of Windows and a name that is too long', () => {
    for (const empty of ['', '   ', '...']) expect(templateError(empty, PNG_FIELDS)).toBe('Enter a name.');
    for (const device of ['CON', 'nul', 'com1.grid', ' aux ']) {
      expect(templateError(device, PNG_FIELDS)).toMatch(/Windows does not allow/);
    }
    expect(templateError('console', PNG_FIELDS)).toBeNull();
    expect(templateError('a'.repeat(MAX_TEMPLATE_LENGTH), PNG_FIELDS)).toBeNull();
    expect(templateError('a'.repeat(MAX_TEMPLATE_LENGTH + 1), PNG_FIELDS)).toMatch(/longer than/);
  });
});

describe('fillTemplate', () => {
  it('puts the values in place of the fields, each as often as it stands there', () => {
    expect(fillTemplate('{name} {name}-{size}', { name: 'SL', size: '10x20' })).toBe('SL SL-10x20');
  });

  it('does not read a value as a template', () => {
    expect(fillTemplate('{name}-{size}', { name: '{size}', size: '1x1' })).toBe('{size}-1x1');
  });

  it('drops dots and spaces at the ends of the template, not of a value', () => {
    expect(fillTemplate(' Grid. ', {})).toBe('Grid');
    expect(fillTemplate('v{version}', { version: '1.0.' })).toBe('v1.0.');
  });

  it('never gives an empty name or a device name', () => {
    expect(fillTemplate('{name}', { name: '' })).toBe('file');
    expect(fillTemplate('{name}', { name: 'CON' })).toBe('_CON');
  });

  it('leaves of the separators around an empty value one, and none at an end', () => {
    const fill = (template: string) => fillTemplate(template, { a: 'A', b: 'B_b', no: '', version: '' });
    expect(fill('{a}-{no}-{b}')).toBe('A-B_b');
    expect(fill('{no}_{a}')).toBe('A');
    expect(fill('{a} - {no}')).toBe('A');
    expect(fill('{a}{no} {b}')).toBe('A B_b');
    expect(fill('{a}, {no}{no}, {b}')).toBe('A, B_b');
    expect(fill('{a}-{no}x{b}')).toBe('A-xB_b');
    expect(fill('[{no}] {a} ({no} - {no})')).toBe('A');
    expect(fill('({no} {a})')).toBe('(A)');
    // The "v" is the label of the version, a word ending in it is not
    expect(fill('v{version}-{a}')).toBe('A');
    expect(fill('{a} V{version} {b}')).toBe('A B_b');
    expect(fill('rev{version}')).toBe('rev');
    // What the user wrote stays where nothing is empty
    expect(fill('-{a}--{b}')).toBe('-A--B_b');
  });

  it('drops the label of an empty version with its brackets, but never a value', () => {
    const fill = (template: string, name = 'Alpha', version = '') =>
      fillTemplate(template, { name, version, no: '' });
    for (const template of [
      '{name} (v{version})', '{name}[v{version}]', '{name} ({no} v{version})', '{name} v {version}',
      '{name}_v.{version}', '{name} [({no}) v{version}]', '(v{version}) {name}',
    ]) {
      expect(fill(template)).toBe('Alpha');
    }
    expect(fill('{name} (v{version})', 'Alpha', '2')).toBe('Alpha (v2)');
    expect(fill('{name} v {version}', 'Alpha', '2')).toBe('Alpha v 2');
    // A "v" or a separator that is a value stays
    expect(fill('{name}-{version}', 'v')).toBe('v');
    expect(fill('{name} {version}', '_')).toBe('_');
    expect(fill('{name}v{version}', 'Alpha')).toBe('Alpha');
    // A word that ends in "v" is not the label
    expect(fill('TV {version}')).toBe('TV');
  });

  it('is "file" where nothing is left', () => {
    expect(fillTemplate('{a} - {b}', { a: '', b: '' })).toBe('file');
  });

  it('cuts a very long name without splitting a character', () => {
    const name = fillTemplate('{name}{name}', { name: '\u{1F600}'.repeat(150) });
    expect(Array.from(name)).toHaveLength(200);
    expect(name.endsWith('\u{1F600}')).toBe(true);
  });
});

describe('insertField', () => {
  it('replaces the selection and leaves the cursor after the field', () => {
    expect(insertField('Grid-', 'date', 5, 5)).toEqual({ text: 'Grid-{date}', cursor: 11 });
    expect(insertField('Grid-name', 'name', 5, 9)).toEqual({ text: 'Grid-{name}', cursor: 11 });
  });
});
