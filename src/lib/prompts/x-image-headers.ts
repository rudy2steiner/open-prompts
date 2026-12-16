/** X's image CDN expects browser image request headers for some edge callers. */
export const X_IMAGE_REQUEST_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  Referer: 'https://twitter.com/',
  Origin: 'https://twitter.com',
};

export function fetchXImage(url: string) {
  return fetch(url, {
    headers: X_IMAGE_REQUEST_HEADERS,
    cache: 'no-store',
    redirect: 'follow',
  });
}
