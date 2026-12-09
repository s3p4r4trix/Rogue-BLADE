import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const roadmap = readFileSync('docs/roadmap.md', 'utf8');
const completedMatches = roadmap.match(/^- \[x\]/gim);
if (completedMatches && completedMatches.length > 0) {
  console.error(
    `[check] Found ${completedMatches.length} completed checkbox(es) in docs/roadmap.md. Delete finished waves/milestones.`,
  );
  process.exit(1);
}
console.log('[check] docs/roadmap.md contains zero completed checkboxes.');

// Specs run through the Angular unit-test builder so signal inputs compile exactly as in the app.
execSync('npx ng test --watch=false', { stdio: 'inherit' });
execSync('node --test "scripts/sim/*.test.mjs"', { stdio: 'inherit' });
execSync('npx ng build', { stdio: 'inherit' });
