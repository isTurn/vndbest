// Only the packaged WebView2 host serves this origin. A wide Android screen
// or a regular browser running on Windows must keep its own behavior.
export const isWindowsClient = globalThis.location?.origin === 'https://vndbest.localhost'

export function coverRequestUrl(url) {
  return isWindowsClient ? url.replace('https://t.vndb.org/', '/api/cover/') : url
}
