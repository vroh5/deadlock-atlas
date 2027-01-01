/**
 * Local shop item illustrations. Any image in `src/assets/shop-icons/<item-slug>.webp`
 * replaces the remote deadlock-api.com icon for that item in the Items list.
 * Files are bundled at build time, so no list needs to be kept here.
 */
const files = import.meta.glob('../assets/shop-icons/*.{webp,png,jpg,jpeg}', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

const bySlug = new Map<string, string>()
for (const [path, url] of Object.entries(files)) {
  const file = path.split('/').pop() ?? ''
  const slug = file.replace(/\.[^.]+$/, '')
  if (slug) bySlug.set(slug, url)
}

export function itemSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Bundled illustration URL for a shop item, or undefined when there is none yet. */
export function localItemIcon(name: string): string | undefined {
  return bySlug.get(itemSlug(name))
}
