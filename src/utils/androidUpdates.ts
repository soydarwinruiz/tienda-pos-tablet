const repository = 'soydarwinruiz/tiendapos-actualizaciones';
export const latestRelease = `https://api.github.com/repos/${repository}/releases/latest`;

export interface AndroidUpdate {
  code: number;
  url: string;
  size: number;
  sha256: string;
}

export function parseRelease(data: unknown, installed: number): AndroidUpdate | null {
  const invalid = new Error('La publicación de GitHub no contiene un APK verificable.');
  if (!data || typeof data !== 'object' || !('tag_name' in data) ||
      typeof data.tag_name !== 'string' || !('assets' in data) || !Array.isArray(data.assets) ||
      ('draft' in data && data.draft) || ('prerelease' in data && data.prerelease)) throw invalid;

  const match = /^android-([1-9]\d*)$/.exec(data.tag_name);
  const code = Number(match?.[1]);
  if (!Number.isSafeInteger(code) || code > 2100000000) throw invalid;
  if (code <= installed) return null;

  const name = `TiendaPOS-${code}.apk`;
  const url = `https://github.com/${repository}/releases/download/android-${code}/${name}`;
  const apk = data.assets.find(asset => asset?.name === name);
  if (!apk || apk.browser_download_url !== url || apk.state !== 'uploaded' ||
      !Number.isSafeInteger(apk.size) || apk.size <= 0 ||
      typeof apk.digest !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(apk.digest)) throw invalid;
  return { code, url, size: apk.size, sha256: apk.digest.slice(7) };
}

export async function verifyApk(update: AndroidUpdate, file: {
  size: number;
  digest(algorithm: 'SHA-256'): Promise<string>;
}) {
  if (file.size !== update.size || await file.digest('SHA-256') !== update.sha256) {
    throw new Error('El APK no coincide con la publicación. Vuelve a descargarlo.');
  }
}
