import {BaseContract, Contract, ContractFunction} from 'ethers'
import type {HardhatRuntimeEnvironment} from 'hardhat/types'

// Kept free of `hardhat` imports so tasks loaded by hardhat.config.ts can use it (as eip1967.ts is)

/*
 * hardhat-deploy types `deployments.read` as `Promise<any>`, and ethers v5 types every method of a `Contract` built
 * from an ABI as `any`. These helpers are the one place that `any` is narrowed: each call site states the type the
 * method's ABI promises, and the no-unsafe-* lint rules then check everything downstream of it.
 */

/** `deployments.read(alias, method, ...args)`, returning the type the method's ABI promises. */
export const readAs = async <T>(
  hre: HardhatRuntimeEnvironment,
  alias: string,
  method: string,
  ...args: unknown[]
): Promise<T> => (await hre.deployments.read(alias, method, ...args)) as T

/** `contract[method](...args)` on an ethers v5 Contract, returning the type the method's ABI promises. */
export const callAs = <T = unknown>(contract: Contract, method: string, ...args: unknown[]): Promise<T> =>
  (contract[method] as ContractFunction<T>)(...args)

/**
 * A Contract built from a minimal ABI, seen through `T`: an interface extending BaseContract that declares the
 * methods the ABI promises, the way typechain's generated types do.
 */
export const contractAs = <T extends BaseContract>(contract: Contract): T => contract as T
