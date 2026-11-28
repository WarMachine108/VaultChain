// Decentralised storage via an IPFS (Kubo) node: HTTP API for add, gateway for fetch.
const trim = (u) => u.replace(/\/+$/, '');

export async function ipfsAdd(apiUrl, bytes) {
  const form = new FormData();
  form.append('file', new Blob([bytes]), 'vault.enc');
  let res;
  try {
    res = await fetch(`${trim(apiUrl)}/api/v0/add?pin=true&cid-version=1`, { method: 'POST', body: form });
  } catch {
    throw new Error('Cannot reach the IPFS node. Is the daemon running and CORS configured? (see README)');
  }
  if (!res.ok) throw new Error(`IPFS upload failed (HTTP ${res.status}).`);
  const { Hash } = await res.json();
  if (!Hash) throw new Error('IPFS did not return a CID.');
  return Hash;
}

export async function ipfsCat(gatewayUrl, cid) {
  if (!/^[a-zA-Z0-9]+$/.test(cid)) throw new Error('Invalid CID on record.');
  let res;
  try {
    res = await fetch(`${trim(gatewayUrl)}/ipfs/${cid}`);
  } catch {
    throw new Error('Cannot reach the IPFS gateway.');
  }
  if (!res.ok) throw new Error(`File not available from IPFS (HTTP ${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}
