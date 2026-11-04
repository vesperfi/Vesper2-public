import type {BatchTransaction} from '@bloq/safe-ops'

/**
 * One transaction of a Safe Transaction Builder JSON, in the typed `contractMethod` form the Safe UI decodes and
 * labels. Raw `data` with `contractMethod: null` would render as "Custom hex data" instead. `contractInputsValues` is
 * `null` for a zero-argument method, as the Safe UI itself exports it; safe-ops types the field as optional, so this
 * overrides it rather than dropping the key from the written JSON.
 */
export interface TxBuilderTransaction extends Omit<
  BatchTransaction,
  'data' | 'contractMethod' | 'contractInputsValues'
> {
  data: null
  contractMethod: {inputs: {name: string; type: string}[]; name: string; payable: boolean}
  contractInputsValues: Record<string, string> | null
}
