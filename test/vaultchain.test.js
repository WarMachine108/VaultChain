import test from 'node:test';
import assert from 'node:assert/strict';
import ganache from 'ganache';
import { BrowserProvider, ContractFactory, Interface } from 'ethers';
import { compile } from '../scripts/compile.js';
import { encryptBytes, decryptBytes, sha256Hex } from '../frontend/js/crypto.js';

const { abi, bytecode } = compile();
const provider = new BrowserProvider(ganache.provider({ logging: { quiet: true }, chain: { chainId: 1337 } }));
const [alice, bob] = [await provider.getSigner(0), await provider.getSigner(1)];
const vault = await new ContractFactory(abi, bytecode, alice).deploy();
await vault.waitForDeployment();
const asBob = vault.connect(bob);
const H1 = '0x' + '11'.repeat(32);

test('register stores owner, hash, CID and emits event', async () => {
  const rc = await (await vault.registerFile('a.txt', 'bafyA', H1, 100)).wait();
  const ev = new Interface(abi).parseLog(rc.logs[0]);
  assert.equal(ev.name, 'FileRegistered');
  const f = await vault.getFile(0);
  assert.equal(f.owner, await alice.getAddress());
  assert.equal(f.fileName, 'a.txt');
  assert.equal(f.cid, 'bafyA');
  assert.equal(f.contentHash, H1);
  assert.equal(f.size, 100n);
  assert.equal(f.active, true);
});

test('rejects empty fields and zero hash', async () => {
  await assert.rejects(vault.registerFile('', 'c', H1, 1));
  await assert.rejects(vault.registerFile('n', '', H1, 1));
  await assert.rejects(vault.registerFile('n', 'c', '0x' + '00'.repeat(32), 1));
});

test('verifyHash detects match and mismatch', async () => {
  assert.equal(await vault.verifyHash(0, H1), true);
  assert.equal(await vault.verifyHash(0, '0x' + '22'.repeat(32)), false);
});

test('files are separated per owner and unknown ids revert', async () => {
  await (await asBob.registerFile('b.txt', 'bafyB', H1, 5)).wait();
  const mine = await vault.getFilesByOwner(await alice.getAddress());
  const his = await vault.getFilesByOwner(await bob.getAddress());
  assert.equal(mine.length, 1); assert.equal(mine[0].fileName, 'a.txt');
  assert.equal(his.length, 1); assert.equal(his[0].fileName, 'b.txt');
  await assert.rejects(vault.getFile(99));
});

test('only the owner can remove a record', async () => {
  await assert.rejects(asBob.removeFile(0));
  await (await vault.removeFile(0)).wait();
  assert.equal((await vault.getFile(0)).active, false);
});

test('AES-GCM round trip, wrong passphrase and tampering', async () => {
  const data = new TextEncoder().encode('top secret contents');
  const blob = await encryptBytes(data, 'correct horse');
  assert.deepEqual(await decryptBytes(blob, 'correct horse'), data);
  await assert.rejects(decryptBytes(blob, 'wrong pass'), /Decryption failed/);
  const bad = blob.slice(); bad[bad.length - 1] ^= 1;
  await assert.rejects(decryptBytes(bad, 'correct horse'), /Decryption failed/);
  assert.notEqual(await sha256Hex(bad), await sha256Hex(blob));
});

test('SHA-256 matches known vector', async () => {
  assert.equal(await sha256Hex(new TextEncoder().encode('abc')),
    '0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('end-to-end: encrypt, store, register, verify, detect tamper, decrypt', async () => {
  const store = new Map(); // stands in for IPFS
  const plain = new TextEncoder().encode('confidential report');
  const blob = await encryptBytes(plain, 'passphrase-1');
  const hash = await sha256Hex(blob);
  store.set('cid1', blob);
  await (await vault.registerFile('report.txt', 'cid1', hash, blob.length)).wait();
  const id = Number(await vault.totalFiles()) - 1;
  assert.equal(await vault.verifyHash(id, await sha256Hex(store.get('cid1'))), true);
  assert.deepEqual(await decryptBytes(store.get('cid1'), 'passphrase-1'), plain);
  const tampered = store.get('cid1').slice(); tampered[20] ^= 0xff;
  assert.equal(await vault.verifyHash(id, await sha256Hex(tampered)), false);
});
