// Cut a string to at most `maxBytes` of UTF-8.
//
// `String.prototype.slice` operates on UTF-16 code units, so slicing the first
// `maxBytes` units of a multibyte body (CJK, emoji, ...) can return more than
// `maxBytes` bytes and split a surrogate pair mid-cut. This binary-searches for
// the largest character index whose encoded length is still <= maxBytes, so the
// returned string never exceeds the budget and a code point is never split.
export function truncateToBytes(text: string, maxBytes: number): string {
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (new TextEncoder().encode(text.slice(0, mid)).length <= maxBytes) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return text.slice(0, lo);
}
