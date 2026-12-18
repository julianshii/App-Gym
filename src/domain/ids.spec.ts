import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateId } from './ids'

const originalRandomUUID = globalThis.crypto?.randomUUID
const originalGetRandomValues = globalThis.crypto?.getRandomValues

function setCryptoMethod(name: 'randomUUID' | 'getRandomValues', value: unknown): void {
  Object.defineProperty(globalThis.crypto, name, {
    configurable: true,
    writable: true,
    value,
  })
}

afterEach(() => {
  setCryptoMethod('randomUUID', originalRandomUUID)
  setCryptoMethod('getRandomValues', originalGetRandomValues)
})

describe('generateId', () => {
  it('usa crypto.randomUUID cuando está disponible', () => {
    setCryptoMethod('randomUUID', () => 'uuid-desde-crypto')

    expect(generateId()).toBe('uuid-desde-crypto')
  })

  it('genera UUID v4 con getRandomValues cuando no hay randomUUID', () => {
    setCryptoMethod('randomUUID', undefined)
    setCryptoMethod('getRandomValues', (bytes: Uint8Array) => {
      for (let index = 0; index < bytes.length; index += 1) {
        bytes[index] = (index * 17) % 256
      }
      return bytes
    })

    expect(generateId()).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
    )
  })

  it('cae a Math.random si no hay API criptográfica', () => {
    setCryptoMethod('randomUUID', undefined)
    setCryptoMethod('getRandomValues', undefined)
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)

    expect(generateId()).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
    )
    random.mockRestore()
  })
})
