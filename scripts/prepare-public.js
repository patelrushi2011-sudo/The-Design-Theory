const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');

fs.rmSync(publicDir, { recursive: true, force: true });
fs.mkdirSync(publicDir, { recursive: true });

for (const file of ['style.css', 'script.js']) {
  const src = path.join(rootDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(publicDir, file));
  }
}

const imagesSrc = path.join(rootDir, 'images');
if (fs.existsSync(imagesSrc)) {
  fs.cpSync(imagesSrc, path.join(publicDir, 'images'), { recursive: true });
}

console.log('Prepared public/ assets for Vercel.');
