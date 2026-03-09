import crypto from 'crypto'

export function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex')
}

export function sha256Buffer(input: Buffer): Buffer {
  return crypto.createHash('sha256').update(input).digest()
}