import fs from 'fs';

const transcript =
  'C:/Users/PiotrS/.cursor/projects/c-Users-PiotrS-adblue-apka/agent-transcripts/70277403-71e6-4c5e-82f7-08ad765684df/70277403-71e6-4c5e-82f7-08ad765684df.jsonl';
const outDir = 'C:/Users/PiotrS/adblue-apka/.restore-work-time';
fs.mkdirSync(outDir, { recursive: true });

const files = {
  'types/work-day.ts': null,
  'styles/work-day-styles.ts': null,
  'components/WorkDaysScreen.tsx': null,
  'hooks/use-work-days.ts': null,
  'utils/work-days-storage.ts': null,
  'utils/work-days-pdf.ts': null,
  'types/work-time-archive.ts': null,
  'utils/work-time-archive-storage.ts': null,
  'components/WorkTimeArchivePanel.tsx': null,
};

function norm(path = '') {
  return String(path).replace(/\\/g, '/').replace(/^.*adblue-apka\//, '');
}

const lines = fs.readFileSync(transcript, 'utf8').split(/\n/).filter(Boolean);
let pastDeletes = false;

for (const line of lines) {
  let obj;
  try {
    obj = JSON.parse(line);
  } catch {
    continue;
  }
  const content = obj?.message?.content;
  if (!Array.isArray(content)) continue;

  for (const part of content) {
    if (part?.type !== 'tool_use') continue;
    const fp = norm(part.input?.path);

    if (part.name === 'Delete' && fp in files) {
      pastDeletes = true;
      continue;
    }
    if (pastDeletes) continue;
    if (!(fp in files)) continue;

    if (part.name === 'Write' && typeof part.input?.contents === 'string') {
      files[fp] = part.input.contents;
    } else if (part.name === 'StrReplace' && files[fp] != null) {
      const oldS = part.input?.old_string;
      const newS = part.input?.new_string;
      if (typeof oldS !== 'string' || typeof newS !== 'string') continue;
      if (!files[fp].includes(oldS)) continue;
      files[fp] = part.input?.replace_all
        ? files[fp].split(oldS).join(newS)
        : files[fp].replace(oldS, newS);
    }
  }
}

for (const [rel, contents] of Object.entries(files)) {
  if (!contents) {
    console.log('MISSING', rel);
    continue;
  }
  const dest = `${outDir}/${rel.replace(/\//g, '__')}`;
  fs.writeFileSync(dest, contents, 'utf8');
  console.log('OK', rel, contents.length);
}
