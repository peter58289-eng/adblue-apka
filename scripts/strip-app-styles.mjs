import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appPath = join(root, 'App.tsx');
const content = readFileSync(appPath, 'utf8');
const marker = '\nconst styles = StyleSheet.create({';
const idx = content.indexOf(marker);
if (idx < 0) {
  console.error('StyleSheet block not found');
  process.exit(1);
}
writeFileSync(appPath, content.slice(0, idx) + '\n', 'utf8');
console.log('Removed StyleSheet block from App.tsx');
