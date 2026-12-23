import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const modules = join(root, 'node_modules');
const lib = join(root, 'app', 'lib');
const fonts = join(root, 'app', 'fonts');
await mkdir(join(lib, 'predicates'), { recursive: true });
await mkdir(join(lib, 'licences'), { recursive: true });
await mkdir(fonts, { recursive: true });

for (const name of ['incircle', 'orient2d', 'util']) {
  await copyFile(join(modules, 'robust-predicates', 'esm', `${name}.js`), join(lib, 'predicates', `${name}.js`));
}
await writeFile(join(lib, 'predicates.js'), "export { orient2d } from './predicates/orient2d.js';\nexport { incircle } from './predicates/incircle.js';\n");

const adapt = async (source, target) => {
  const text = await readFile(join(modules, source), 'utf8');
  await writeFile(join(lib, target), text.replace(/from\s*['"]robust-predicates['"]/g, "from './predicates.js'"));
};
await adapt('delaunator/index.js', 'delaunator.js');
await adapt('@kninnug/constrainautor/lib/Constrainautor.mjs', 'constrainautor.js');

for (const name of ['three.core.js', 'three.module.js']) await copyFile(join(modules, 'three', 'build', name), join(lib, name));

const pdf = join(modules, 'pdfjs-dist');
await mkdir(join(lib, 'pdf', 'fonts'), { recursive: true });
for (const name of ['pdf.min.mjs', 'pdf.worker.min.mjs']) await copyFile(join(pdf, 'build', name), join(lib, 'pdf', name));
for (const name of await readdir(join(pdf, 'standard_fonts'))) await copyFile(join(pdf, 'standard_fonts', name), join(lib, 'pdf', 'fonts', name));

await mkdir(join(lib, 'ocr'), { recursive: true });
for (const [target, source] of Object.entries({
  'tesseract.esm.min.js': 'tesseract.js/dist/tesseract.esm.min.js',
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'core.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
})) await copyFile(join(modules, source), join(lib, 'ocr', target));

const licences = {
  'tesseract.txt': 'tesseract.js-core/LICENSE',
  'delaunator.txt': 'delaunator/LICENSE',
  'constrainautor.txt': '@kninnug/constrainautor/LICENSE',
  'robust-predicates.txt': 'robust-predicates/LICENSE',
  'three.txt': 'three/LICENSE',
  'pdfjs.txt': 'pdfjs-dist/LICENSE',
  'national-park.txt': '@fontsource-variable/national-park/LICENSE',
};
for (const [target, source] of Object.entries(licences)) await copyFile(join(modules, source), join(lib, 'licences', target));

for (const subset of ['latin', 'latin-ext']) {
  await copyFile(
    join(modules, '@fontsource-variable/national-park/files', `national-park-${subset}-wght-normal.woff2`),
    join(fonts, `national-park-${subset}.woff2`),
  );
}
