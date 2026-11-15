import fs from 'fs';

const transcript =
  'C:/Users/PiotrS/.cursor/projects/c-Users-PiotrS-adblue-apka/agent-transcripts/70277403-71e6-4c5e-82f7-08ad765684df/70277403-71e6-4c5e-82f7-08ad765684df.jsonl';
const out = 'C:/Users/PiotrS/adblue-apka/.restore-work-time/components__AppMenu.tsx';

let content = null;
const lines = fs.readFileSync(transcript, 'utf8').split(/\n/).filter(Boolean);
for (const line of lines) {
  let obj;
  try {
    obj = JSON.parse(line);
  } catch {
    continue;
  }
  const parts = obj?.message?.content;
  if (!Array.isArray(parts)) continue;
  for (const part of parts) {
    if (part?.type !== 'tool_use' || part.name !== 'Write') continue;
    const path = String(part.input?.path || '').replace(/\\/g, '/');
    if (!path.endsWith('components/AppMenu.tsx')) continue;
    const c = part.input?.contents;
    if (typeof c === 'string' && c.includes('Archiwum czasu pracy')) {
      content = c;
    }
  }
}
if (!content) {
  console.log('NOT FOUND');
  process.exit(1);
}
fs.writeFileSync(out, content);
console.log('OK', content.length);
