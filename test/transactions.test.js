import test from 'node:test';
import assert from 'node:assert/strict';
import ganache from 'ganache';
import { BrowserProvider, ContractFactory } from 'ethers';
import { compile } from '../scripts/compile.js';
import { sendWithNonce } from '../frontend/js/transactions.js';

test('uses the node nonce, adds a gas margin and bounds confirmation waiting', async () => {
  const provider = { send: async (method, args) => {
    assert.equal(method, 'eth_getTransactionCount');
    assert.deepEqual(args, ['owner', 'pending']);
    return '0x1';
  } };
  const method = async (name, overrides) => {
    assert.equal(name, 'file');
    assert.deepEqual(overrides, { nonce: 1, gasLimit: 122n });
    return { wait: async (confirmations, timeout) => {
      assert.equal(confirmations, 1);
      assert.equal(timeout, 60000);
      return 'receipt';
    } };
  };
  method.estimateGas = async (name, overrides) => {
    assert.deepEqual(overrides, { nonce: 1 });
    return 101n;
  };
  assert.equal(await sendWithNonce(provider, 'owner', method, ['file']), 'receipt');
});

test('failed estimation does not submit a transaction', async () => {
  let sent = false;
  const method = async () => { sent = true; };
  method.estimateGas = async () => { throw new Error('NotOwner'); };
  await assert.rejects(sendWithNonce({ send: async () => '0x2' }, 'owner', method, []), /NotOwner/);
  assert.equal(sent, false);
});

test('registration and removal use consecutive live Ganache nonces', async () => {
  const node = ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337 } });
  const provider = new BrowserProvider(node);
  try {
    const signer = await provider.getSigner();
    const owner = await signer.getAddress();
    const { abi, bytecode } = compile();
    const vault = await new ContractFactory(abi, bytecode, signer).deploy();
    await vault.waitForDeployment();
    const hash = '0x' + '11'.repeat(32);
    await sendWithNonce(provider, owner, vault.registerFile, ['test.txt', 'bafyTest', hash, 44]);
    assert.equal((await vault.getFile(0)).active, true);
    await sendWithNonce(provider, owner, vault.removeFile, [0]);
    assert.equal((await vault.getFile(0)).active, false);
    assert.equal(await provider.send('eth_getTransactionCount', [owner, 'latest']), '0x3');
  } finally {
    provider.destroy();
    await node.disconnect();
  }
});
