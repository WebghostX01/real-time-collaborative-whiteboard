/**
 * A unique id for a new shape.
 *
 * crypto.randomUUID only exists on https and localhost. Testing on a phone
 * over your Wi-Fi (http://192.168...) would crash without the fallback.
 */
export function createId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
