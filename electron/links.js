import { net } from 'electron';

const LARGEST = 25e6;

export async function fetchLink(address) {
  const url = new URL(String(address));
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('lien invalide');
  const response = await net.fetch(url.href, { signal: AbortSignal.timeout(20000), credentials: 'omit' });
  if (!response.ok) throw new Error(`réponse ${response.status}`);
  const parts = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    if (size > LARGEST) throw new Error('fichier trop gros');
    parts.push(part);
  }
  return { type: (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), url: response.url || url.href, bytes: new Uint8Array(Buffer.concat(parts)) };
}
