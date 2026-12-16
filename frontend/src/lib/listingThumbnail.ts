export function listingThumbnailUrl(url: string) {
  return /^\/api\/v1\/(?:media|listing-photos)\/[\w-]+$/.test(url) ? url + '/thumbnail' : url;
}
