import { checkForUpdate, latestReleaseUrl } from '../update';

const apk = 'https://github.com/OsdyOrtiz/osdy-code-go/releases/download/v1.0.0-build.5/osdy-code-go-v1.0.0-build.5.apk';
const page = 'https://github.com/OsdyOrtiz/osdy-code-go/releases/tag/v1.0.0-build.5';
const release = {
  tag_name: 'v1.0.0-build.5',
  html_url: page,
  assets: [
    { name: 'notes.txt', browser_download_url: 'https://example.com/notes.txt' },
    { name: 'osdy-code-go-v1.0.0-build.5.apk', browser_download_url: apk },
  ],
};

function respond(body: unknown, ok = true) {
  return jest.fn(async (_url: string) => ({ ok, json: async () => body }));
}

test('a newer build on GitHub offers its APK', async () => {
  const fetcher = respond(release);
  await expect(checkForUpdate(4, fetcher)).resolves.toEqual({ tag: 'v1.0.0-build.5', url: apk });
  expect(fetcher).toHaveBeenCalledWith(latestReleaseUrl);
});

test.each([5, 6])('build %i already has the latest release', async (build) => {
  await expect(checkForUpdate(build, respond(release))).resolves.toBeUndefined();
});

test('a build without a version code (local dev build) never asks GitHub', async () => {
  const fetcher = respond(release);
  await expect(checkForUpdate(undefined, fetcher)).resolves.toBeUndefined();
  expect(fetcher).not.toHaveBeenCalled();
});

test('a release without an APK points to its page', async () => {
  await expect(checkForUpdate(1, respond({ ...release, assets: [] })))
    .resolves.toEqual({ tag: 'v1.0.0-build.5', url: page });
});

test.each([
  ['a tag without a build number', { ...release, tag_name: 'v1.0.0' }],
  ['a missing tag', { html_url: page }],
  ['a non-object body', 'nope'],
])('%s is ignored', async (_case, body) => {
  await expect(checkForUpdate(1, respond(body))).resolves.toBeUndefined();
});

test('a failed request or an error status is ignored', async () => {
  await expect(checkForUpdate(1, respond(release, false))).resolves.toBeUndefined();
  await expect(checkForUpdate(1, async () => { throw new Error('offline'); })).resolves.toBeUndefined();
});
