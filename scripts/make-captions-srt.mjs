// Writes docs/demo-captions.srt from src/ui/demoCaptions.ts (the same lines as the in-app overlay).
// Usage: npm run captions   (Node 22.18+ runs the TypeScript module directly by stripping types.)
import { writeFileSync } from 'node:fs';
import { toSrt } from '../src/ui/demoCaptions.ts';

writeFileSync(new URL('../docs/demo-captions.srt', import.meta.url), toSrt());
console.log('wrote docs/demo-captions.srt');
