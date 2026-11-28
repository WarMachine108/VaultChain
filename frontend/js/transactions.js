// Read the node's current nonce rather than relying on wallet history after a local reset.
// The caller still signs and approves the transaction in MetaMask.
export async function sendWithNonce(provider, account, method, args) {
  const value = await provider.send('eth_getTransactionCount', [account, 'pending']);
  const nonce = Number(BigInt(value));
  const estimate = await method.estimateGas(...args, { nonce });
  const gasLimit = (estimate * 120n + 99n) / 100n;
  const tx = await method(...args, { nonce, gasLimit });
  // A queued nonce must not leave the interface waiting forever.
  return tx.wait(1, 60000);
}
