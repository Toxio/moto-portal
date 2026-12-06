export function listingThumbnailUrl(url: string) {
  return /^\/api\/v1\/media\/[\w-]+$/.test(url) ? url + '/thumbnail' : url;
}
