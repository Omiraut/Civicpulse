import { readFileSync } from 'node:fs';
import { ZodError } from 'zod';
import { parsePilot, reviewGaps } from '../src/lib/pilot-catalog';

try {
  const file = process.argv[2] ?? 'pilot/catalog.json';
  const pilot = parsePilot(JSON.parse(readFileSync(file, 'utf8')));
  console.log(`${pilot.district} · ${pilot.version} · ${pilot.mode}`);
  console.log(`${pilot.areas.length} areas, ${pilot.desks.length} desks, ${pilot.rules.length} automatic routing rules`);
  if (pilot.mode === 'proposed') {
    const gaps = reviewGaps(pilot);
    for (const gap of gaps) console.log(`- ${gap}`);
    if (!gaps.length) console.log('Evidence fields are present. Partner sign-off remains required.');
    console.log('Proposal validation only. No database changes made.');
  }
} catch (error) {
  if (error instanceof ZodError) {
    for (const issue of error.issues) console.error(`${issue.path.join('.')}: ${issue.message}`);
  } else {
    console.error(error instanceof Error ? error.message : 'Could not read the pilot catalog.');
  }
  process.exitCode = 1;
}
