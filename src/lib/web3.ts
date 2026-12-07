/** Minimal EIP-1193 helpers (MetaMask, Coinbase Wallet, Rabby, Brave…). No SDK required. */

export function hasInjectedWallet(): boolean {
  return typeof window !== 'undefined' && !!window.ethereum;
}

export async function connectInjectedWallet(): Promise<string> {
  if (!window.ethereum) throw new Error('No browser wallet found. Install MetaMask or another Web3 wallet.');
  const accounts = (await window.ethereum.request({ method: 'eth_requestAccounts' })) as string[];
  if (!accounts?.length) throw new Error('No account was shared by the wallet.');
  return accounts[0];
}

export async function getChainId(): Promise<string> {
  if (!window.ethereum) throw new Error('No wallet');
  return (await window.ethereum.request({ method: 'eth_chainId' })) as string;
}

const CHAIN_NAMES: Record<string, string> = {
  '0x1': 'Ethereum',
  '0x38': 'BNB Smart Chain',
  '0x89': 'Polygon',
  '0xa': 'Optimism',
  '0xa4b1': 'Arbitrum',
  '0x2105': 'Base',
  '0xaa36a7': 'Sepolia testnet',
};
export const chainName = (id: string) => CHAIN_NAMES[id] ?? `Chain ${parseInt(id, 16)}`;

/** Sends native ETH/BNB to `to`. Amount in ether units. Returns the tx hash. */
export async function sendNative(from: string, to: string, amountEther: number): Promise<string> {
  if (!window.ethereum) throw new Error('No wallet');
  const wei = BigInt(Math.round(amountEther * 1e9)) * 10n ** 9n; // 9-decimal precision is plenty for UI input
  const hash = (await window.ethereum.request({
    method: 'eth_sendTransaction',
    params: [{ from, to, value: `0x${wei.toString(16)}` }],
  })) as string;
  return hash;
}

export function walletErrorMessage(err: unknown): string {
  const e = err as { code?: number; message?: string };
  if (e?.code === 4001) return 'Request was rejected in your wallet.';
  if (e?.code === -32002) return 'A wallet request is already open — check your wallet extension.';
  return e?.message || 'Wallet request failed.';
}
