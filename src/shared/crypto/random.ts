import crypto from 'crypto'

export function randomHex(bytes: number): string {
  return crypto.randomBytes(bytes).toString('hex')
}

export function randomBase64Url(bytes: number): string {
  return crypto.randomBytes(bytes).toString('base64url')
}