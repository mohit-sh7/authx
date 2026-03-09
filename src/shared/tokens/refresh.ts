export function parseRefreshToken(token: string): string | null {
  const idx = token.indexOf('.')
  if (idx <= 0) return null
  return token.slice(0, idx)
}