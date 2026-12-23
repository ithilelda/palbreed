import type { PalId } from './types'

const modules = import.meta.glob('../assets/pal-icons/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const iconUrls = new Map<PalId, string>()
for (const [path, url] of Object.entries(modules)) {
  const filename = path.slice(path.lastIndexOf('/') + 1)
  iconUrls.set(filename.slice(0, -'.webp'.length), url)
}

export function palIconUrl(id: PalId): string | undefined {
  return iconUrls.get(id)
}
