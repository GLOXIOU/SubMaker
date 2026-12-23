import { app, shell } from 'electron';
import { access, cp, mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';

const folder = () => join(app.getPath('userData'), 'caissons');
const settingsFile = () => join(app.getPath('userData'), 'reglages.json');
const valid = (id) => typeof id === 'string' && /^[a-z0-9-]{3,64}$/.test(id);

async function writeSafely(path, value) {
  const draft = `${path}.tmp`;
  await writeFile(draft, JSON.stringify(value, null, 2), 'utf8');
  await rename(draft, path);
}

export async function listCabinets() {
  await mkdir(folder(), { recursive: true });
  const names = (await readdir(folder())).filter((name) => name.endsWith('.json'));
  const items = await Promise.all(
    names.map(async (name) => {
      try {
        const cabinet = JSON.parse(await readFile(join(folder(), name), 'utf8'));
        return cabinet && valid(cabinet.id) && Array.isArray(cabinet.boards) && cabinet.driver ? cabinet : null;
      } catch {
        return null;
      }
    }),
  );
  return items.filter(Boolean).sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
}

export async function saveCabinet(cabinet) {
  if (!valid(cabinet?.id)) throw new Error('identifiant invalide');
  await mkdir(folder(), { recursive: true });
  await writeSafely(join(folder(), `${cabinet.id}.json`), cabinet);
}

export async function removeCabinet(id) {
  if (!valid(id)) throw new Error('identifiant invalide');
  await shell.trashItem(join(folder(), `${id}.json`));
}

export async function readSettings() {
  try {
    return JSON.parse(await readFile(settingsFile(), 'utf8'));
  } catch {
    return {};
  }
}

export async function writeSettings(settings) {
  await mkdir(app.getPath('userData'), { recursive: true });
  await writeSafely(settingsFile(), settings);
}

const SHEETS = ['pdf', 'png', 'jpg', 'jpeg', 'webp'];
const SONGS = ['.mp3', '.wav', '.flac', '.ogg', '.opus', '.m4a', '.aac', '.webm'];
const place = (name) => join(app.getPath('userData'), name);

async function sheetFile(id) {
  if (!valid(id)) throw new Error('identifiant invalide');
  const names = await readdir(place('fiches')).catch(() => []);
  return names.find((name) => SHEETS.some((extension) => name === `${id}.${extension}`)) ?? null;
}

export const sheets = {
  async save(id, extension, bytes) {
    if (!valid(id) || !SHEETS.includes(extension)) throw new Error('fiche invalide');
    await mkdir(place('fiches'), { recursive: true });
    await writeFile(join(place('fiches'), `${id}.${extension}`), Buffer.from(bytes));
  },
  async read(id) {
    const name = await sheetFile(id);
    return name ? { extension: extname(name).slice(1), bytes: await readFile(join(place('fiches'), name)) } : null;
  },
  async remove(id) {
    const name = await sheetFile(id);
    if (name) await shell.trashItem(join(place('fiches'), name));
  },
};

function songFile(name) {
  const clean = basename(String(name)).replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim();
  if (clean !== name || clean.startsWith('.') || !SONGS.includes(extname(clean).toLowerCase())) throw new Error('fichier audio invalide');
  return join(place('sons'), clean);
}

export const songs = {
  async list() {
    const names = await readdir(place('sons')).catch(() => []);
    return names.filter((name) => SONGS.includes(extname(name).toLowerCase())).sort((a, b) => a.localeCompare(b, 'fr'));
  },
  async save(name, bytes) {
    const path = songFile(name);
    await mkdir(place('sons'), { recursive: true });
    await writeFile(path, Buffer.from(bytes));
  },
  read: (name) => readFile(songFile(name)),
  remove: (name) => shell.trashItem(songFile(name)),
};

export async function inherit() {
  const old = join(app.getPath('appData'), 'Grosse Caisse');
  const exists = (path) => access(path).then(() => true, () => false);
  if (old === app.getPath('userData') || (await exists(folder())) || !(await exists(join(old, 'caissons')))) return;
  for (const name of ['reglages.json', 'fiches', 'sons', 'caissons']) if (await exists(join(old, name))) await cp(join(old, name), place(name), { recursive: true });
}
