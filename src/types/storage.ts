export interface AccountScope {
  readonly environment: 'production' | 'sandbox'
  readonly account: 'device' | 'unverified' | `u${number}`
  readonly generation: number
}

export type StoredValue = [key: string, value: string | null]

/** Immutable Web Storage inputs and outputs for one recoverable publication. */
export interface StoredCommit {
  before: StoredValue[]
  after: StoredValue[]
}
