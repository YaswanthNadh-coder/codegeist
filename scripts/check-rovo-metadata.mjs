import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const root = path.resolve(import.meta.dirname, '..');
const manifestPath = path.join(root, 'manifest.yml');
const manifest = yaml.load(fs.readFileSync(manifestPath, 'utf8'));

const RECOMMENDED_BLOCK = `app:
  rovo:
    tag: decision
    description: Decision memory, briefings, and conflict warnings for teams.
    keywords: [decisions, adr, context]`;

const rovo = manifest?.app?.rovo;
console.log('=== Precedent Rovo Metadata Check ===\n');

if (!rovo) {
  console.log('Status: app.rovo is NOT present in manifest.yml.');
  console.log(
    'Note: @forge/manifest@13.10.0 (latest checked 13 Dec 2026) rejects app.rovo in schema validation.'
  );
  console.log('When deploying with a CLI version that supports it (required from 5 Jan 2027), add:\n');
  console.log(RECOMMENDED_BLOCK);
} else {
  const tag = String(rovo.tag || '');
  const desc = String(rovo.description || '');
  const keywords = Array.isArray(rovo.keywords) ? rovo.keywords.map(String) : [];
  const combinedKwLen = keywords.join('').length;

  console.log(`Status: app.rovo present (tag="${tag}" [${tag.length}/8], desc=${desc.length}/100, keywords=${combinedKwLen}/50)`);
  if (!tag || tag.length > 8) {
    console.error('ERROR: app.rovo.tag must be 1..8 characters.');
    process.exitCode = 1;
  }
  if (!desc || desc.length > 100) {
    console.error('ERROR: app.rovo.description must be 1..100 characters.');
    process.exitCode = 1;
  }
  if (keywords.length === 0 || combinedKwLen > 50) {
    console.error('ERROR: app.rovo.keywords combined length must be 1..50 characters.');
    process.exitCode = 1;
  }
}

for (const skill of manifest?.modules?.['rovo:skill'] || []) {
  const dir = skill?.source?.dir;
  if (!dir) continue;
  const skillMdPath = path.join(root, dir, 'SKILL.md');
  if (!fs.existsSync(skillMdPath)) continue;
  const raw = fs.readFileSync(skillMdPath, 'utf8');
  const match = raw.match(/^name:\s*(.+)$/m);
  const skillName = match?.[1]?.trim() || '';
  console.log(`Skill "${skill.key}": name="${skillName}" (${skillName.length}/55 chars)`);
  if (skillName.length > 55) {
    console.error(`ERROR: Skill name "${skillName}" exceeds 55 characters.`);
    process.exitCode = 1;
  }
}
