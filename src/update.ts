// Release builds are tagged v<version>-build.<N> by .github/workflows/release.yml,
// and N is also the APK's android.versionCode.
export const latestReleaseUrl = 'https://api.github.com/repos/OsdyOrtiz/osdy-code-go/releases/latest';

export type Update = { tag: string; url: string };

type Fetcher = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/** Returns the latest GitHub release when it is newer than this build; failures count as no update. */
export async function checkForUpdate(currentBuild: number | undefined, fetcher: Fetcher = fetch): Promise<Update | undefined> {
  if (currentBuild === undefined) return; // Local dev builds have no version code.
  try {
    const response = await fetcher(latestReleaseUrl);
    if (!response.ok) return;
    const release = await response.json();
    if (typeof release !== 'object' || release === null) return;
    const { tag_name: tag, html_url: page, assets } = release as {
      tag_name?: unknown; html_url?: unknown; assets?: unknown;
    };
    if (typeof tag !== 'string') return;
    const build = /-build\.(\d+)$/.exec(tag);
    if (!build || Number(build[1]) <= currentBuild) return;
    const apk = Array.isArray(assets) ? assets.find((asset: { name?: unknown }) =>
      typeof asset?.name === 'string' && asset.name.endsWith('.apk')) as { browser_download_url?: unknown } | undefined : undefined;
    const url = typeof apk?.browser_download_url === 'string' ? apk.browser_download_url : page;
    return typeof url === 'string' ? { tag, url } : undefined;
  } catch {
    return;
  }
}
