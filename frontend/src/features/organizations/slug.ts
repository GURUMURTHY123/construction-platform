/**
 * Turns a name into a URL-friendly suggestion that satisfies the shared slug rule:
 * "Apex Builders & Co." becomes "apex-builders-co".
 */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // drop accents: "Café" becomes "Cafe"
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
}
