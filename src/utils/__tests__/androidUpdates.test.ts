import { describe, expect, it } from 'vitest';
import { parseRelease, verifyApk } from '../androidUpdates';

const sha256 = 'a'.repeat(64);
const asset = {
  name: 'TiendaPOS-12.apk',
  browser_download_url: 'https://github.com/soydarwinruiz/tiendapos-actualizaciones/releases/download/android-12/TiendaPOS-12.apk',
  size: 100,
  digest: 'sha256:' + sha256,
  state: 'uploaded',
};
const release = { tag_name: 'android-12', assets: [asset] };

describe('Actualizaciones Android', () => {
  it('compara números de compilación y evita reinstalar o retroceder', () => {
    expect(parseRelease(release, 9)).toMatchObject({ code: 12, sha256 });
    expect(parseRelease(release, 12)).toBeNull();
    expect(parseRelease(release, 13)).toBeNull();
  });
  it.each([
    { draft: true }, { prerelease: true }, { tag_name: 'android-12beta' },
    { assets: [] }, { assets: [{ ...asset, digest: null }] },
    { assets: [{ ...asset, browser_download_url: 'https://example.org/TiendaPOS-12.apk' }] },
  ])('rechaza publicaciones no válidas %j', change => {
    expect(() => parseRelease({ ...release, ...change }, 2)).toThrow();
  });
  it('exige el tamaño y SHA-256 publicados antes de instalar', async () => {
    const next = parseRelease(release, 2)!;
    const file = { size: 100, digest: async () => sha256 };
    await expect(verifyApk(next, file)).resolves.toBeUndefined();
    await expect(verifyApk(next, { ...file, size: 99 })).rejects.toThrow();
    await expect(verifyApk(next, { ...file, digest: async () => 'b'.repeat(64) })).rejects.toThrow();
  });
});
