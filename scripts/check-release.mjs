// Run by the release workflow before anything is built: `node scripts/check-release.mjs v1.0.0 notes.md`.
// The tag must be the version of package.json, and CHANGELOG.md must have notes for it; they are written to the
// file. A third argument names another project folder.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The text under `## [version]` up to the next version; null when there is no such heading. */
export function releaseNotes(changelog, version) {
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith('## '));
  return (
    rest
      .slice(0, end < 0 ? rest.length : end)
      // The link definitions of Keep a Changelog stand at the end of the file, under the last section
      .filter((line) => !/^\[[^\]]+\]:\s/.test(line))
      .join('\n')
      .trim()
  );
}

/** The notes of the release, or an Error that says why there must be none. */
export function checkRelease(tag, version, changelog) {
  if (tag !== `v${version}`) throw new Error(`The tag ${tag} does not match version ${version} of package.json.`);
  const notes = releaseNotes(changelog, version);
  if (notes === null) throw new Error(`CHANGELOG.md has no section "## [${version}]".`);
  if (!notes.replace(/^#+ .*$/gm, '').trim()) throw new Error(`The section of ${version} in CHANGELOG.md is empty.`);
  return `${notes}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [tag, output, folder = '.'] = process.argv.slice(2);
  try {
    if (!tag || !output) throw new Error('Usage: check-release.mjs <tag> <notes-file> [project-folder]');
    const { version } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
    let changelog;
    try {
      changelog = readFileSync(join(folder, 'CHANGELOG.md'), 'utf8');
    } catch {
      throw new Error('CHANGELOG.md is missing.');
    }
    writeFileSync(output, checkRelease(tag, version, changelog));
    console.log(`Release notes of ${version} written to ${output}`);
  } catch (error) {
    console.log(`::error::${error.message}`);
    process.exit(1);
  }
}
