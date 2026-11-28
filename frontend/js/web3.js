// Wallet + smart-contract interaction (ethers v6 loaded globally from lib/ethers.umd.min.js)
import { CONTRACT_ADDRESS, CHAIN_ID, ABI } from './config.js';
import { sendWithNonce } from './transactions.js';

let contract = null;
let account = null;
let provider = null;

async function withTimeout(p, ms, msg) {
  let timer;
  try {
    return await Promise.race([p, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(msg)), ms);
    })]);
  } finally { clearTimeout(timer); }
}
const NODE_MSG = 'No response from the blockchain node. Is Ganache running on http://127.0.0.1:8545 ?';

const toRec = (r) => ({
  id: Number(r.id), owner: r.owner, fileName: r.fileName, cid: r.cid,
  contentHash: String(r.contentHash).toLowerCase(), size: Number(r.size),
  timestamp: Number(r.timestamp), active: r.active
});

async function switchChain() {
  const chainId = '0x' + CHAIN_ID.toString(16);
  try {
    await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
  } catch (e) {
    const unknown = e?.code === 4902 || e?.data?.originalError?.code === 4902 || /unrecognized chain/i.test(e?.message || '');
    if (!unknown) throw e;
    await window.ethereum.request({
      method: 'wallet_addEthereumChain',
      params: [{ chainId, chainName: 'Ganache Local', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: ['http://127.0.0.1:8545'] }]
    });
  }
}

export async function connect(onStep = () => {}) {
  const { ethers } = window;
  if (!ethers) throw new Error('ethers failed to load (frontend/lib/ethers.umd.min.js missing). Run "npm install".');
  if (!window.ethereum) throw new Error('No Web3 wallet found. Install MetaMask and open this page via http://localhost:8000.');
  onStep('Waiting for MetaMask… check the extension popup.');
  // Reconnecting must not leave old providers polling the node.
  provider?.destroy();
  provider = new ethers.BrowserProvider(window.ethereum);
  await provider.send('eth_requestAccounts', []); // opens the MetaMask popup immediately
  onStep('Checking network…');
  let net = await withTimeout(provider.getNetwork(), 15000, NODE_MSG);
  if (Number(net.chainId) !== CHAIN_ID) {
    onStep('Asking MetaMask to switch to the Ganache network…');
    await switchChain();
    provider.destroy();
    provider = new ethers.BrowserProvider(window.ethereum); // fresh provider after the network change
    net = await withTimeout(provider.getNetwork(), 15000, NODE_MSG);
    if (Number(net.chainId) !== CHAIN_ID) {
      throw new Error(`Wrong network. Switch MetaMask to chain ID ${CHAIN_ID} (Ganache). Currently on ${net.chainId}.`);
    }
  }
  onStep('Checking contract…');
  if ((await withTimeout(provider.getCode(CONTRACT_ADDRESS), 15000, NODE_MSG)) === '0x') {
    throw new Error('VaultChain contract not found on this network. Run "npm run deploy" and refresh.');
  }
  const signer = await provider.getSigner();
  account = await signer.getAddress();
  contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);
  return account;
}

export async function registerFile(name, cid, hash, size) {
  return sendWithNonce(provider, account, contract.registerFile, [name, cid, hash, size]);
}

export async function getMyFiles() {
  const list = await withTimeout(contract.getFilesByOwner(account), 15000, NODE_MSG);
  return list.map(toRec).filter((r) => r.active);
}

export async function removeFile(id) {
  return sendWithNonce(provider, account, contract.removeFile, [id]);
}

export function friendlyError(e) {
  const errors = [e?.info?.error?.data?.originalError, e?.error?.data?.originalError,
    e?.data?.originalError, e?.info?.error, e?.error, e].filter(Boolean);
  if (errors.some((error) => error.code === 'ACTION_REJECTED' || error.code === 4001)) return 'Request rejected in wallet.';
  if (errors.some((error) => error.code === -32002)) return 'MetaMask already has a pending request. Open the MetaMask extension and approve or reject it.';
  if (errors.some((error) => error.code === 'TIMEOUT')) return 'The transaction is still unconfirmed. Check MetaMask Activity before retrying; it may still be pending on Ganache.';
  if (errors.some((error) => error.code === 'NONCE_EXPIRED' || /nonce/i.test(error.message || ''))) return 'Wallet transaction number is out of sync with Ganache. Cancel pending wallet requests and clear activity and nonce data for the Ganache demo account, then reconnect.';
  if (e?.revert?.name) return `Contract rejected the call: ${e.revert.name}.`;
  // ethers may wrap the useful RPC message in a generic UNKNOWN_ERROR.
  const detail = errors.find((error) => typeof error.message === 'string' && error !== e)?.message;
  if (detail) return detail;
  return e?.shortMessage || e?.message || String(e);
}
