import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const mdPath = join(root, 'docs', 'instrukcja-obslugi-adblue.md');
const htmlPath = join(root, 'docs', 'instrukcja-obslugi-adblue.html');
const pdfPath = join(root, 'docs', 'instrukcja-obslugi-adblue.pdf');

const md = readFileSync(mdPath, 'utf8');
const body = marked.parse(md);

const html = `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="UTF-8" />
  <title>Instrukcja obsługi aplikacji AdBlue</title>
  <style>
    @page { margin: 18mm 15mm; }
    body {
      font-family: "Segoe UI", Arial, sans-serif;
      font-size: 11pt;
      line-height: 1.55;
      color: #1a1a1a;
      max-width: 100%;
      margin: 0;
      padding: 0;
    }
    h1 {
      color: #1565c0;
      font-size: 22pt;
      border-bottom: 2px solid #1565c0;
      padding-bottom: 8px;
      margin-top: 0;
      page-break-after: avoid;
    }
    h2 {
      color: #1976d2;
      font-size: 14pt;
      margin-top: 1.4em;
      page-break-after: avoid;
    }
    h3 {
      color: #333;
      font-size: 12pt;
      page-break-after: avoid;
    }
    p, li { orphans: 3; widows: 3; }
    table {
      border-collapse: collapse;
      width: 100%;
      margin: 0.8em 0 1.2em;
      font-size: 10pt;
      page-break-inside: avoid;
    }
    th, td {
      border: 1px solid #bbb;
      padding: 7px 10px;
      text-align: left;
      vertical-align: top;
    }
    th { background: #e3f2fd; font-weight: 600; }
    tr:nth-child(even) td { background: #fafafa; }
    hr {
      border: none;
      border-top: 1px solid #ddd;
      margin: 1.5em 0;
    }
    pre {
      background: #f5f5f5;
      border: 1px solid #e0e0e0;
      border-radius: 4px;
      padding: 12px 14px;
      font-size: 10pt;
      white-space: pre-wrap;
      page-break-inside: avoid;
    }
    code {
      background: #f0f0f0;
      padding: 1px 4px;
      border-radius: 3px;
      font-size: 0.95em;
    }
    strong { color: #111; }
    em { color: #555; }
    ul, ol { padding-left: 1.4em; }
    li { margin: 0.25em 0; }
  </style>
</head>
<body>
${body}
</body>
</html>`;

writeFileSync(htmlPath, html, 'utf8');

const chromePaths = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

let browser = null;
for (const p of chromePaths) {
  try {
    readFileSync(p);
    browser = p;
    break;
  } catch {
    /* try next */
  }
}

if (!browser) {
  console.error('Nie znaleziono Chrome ani Edge do generowania PDF.');
  process.exit(1);
}

execFileSync(browser, [
  '--headless=new',
  '--disable-gpu',
  '--no-pdf-header-footer',
  `--print-to-pdf=${pdfPath}`,
  resolve(htmlPath),
], { stdio: 'inherit' });

console.log(`PDF zapisany: ${pdfPath}`);
