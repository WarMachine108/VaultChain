import { encryptBytes, decryptBytes, sha256Hex } from './crypto.js';
import { ipfsAdd, ipfsCat } from './ipfs.js';
import * as chain from './web3.js';

window.__vaultLoaded = true;
const $ = (id) => document.getElementById(id);
let pendingRec = null;
let busy = false;

function status(msg, kind = 'info') { const el = $('status'); el.textContent = msg; el.className = kind; }
function passphrase() {
  const v = $('pass').value;
  if (v.length < 8) throw new Error('Enter a passphrase of at least 8 characters.');
  return v;
}
async function run(fn) {
  if (busy) return;
  busy = true;
  document.querySelectorAll('#app button, #connect').forEach((b) => (b.disabled = true));
  try { await fn(); } catch (e) { console.error(e); status(chain.friendlyError(e), 'error'); }
  finally {
    busy = false;
    document.querySelectorAll('#app button, #connect').forEach((b) => (b.disabled = false));
  }
}
function save(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes]));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function fetchChecked(rec) {
  const blob = await ipfsCat($('gateway').value.trim(), rec.cid);
  const hash = await sha256Hex(blob);
  return { blob, hash, ok: hash === rec.contentHash };
}

async function refresh() {
  const files = await chain.getMyFiles();
  const body = $('rows');
  body.replaceChildren();
  $('empty').hidden = files.length > 0;
  for (const rec of files) {
    const tr = document.createElement('tr');
    const cell = (text) => { const td = document.createElement('td'); td.textContent = text; tr.append(td); return td; };
    cell(rec.fileName);
    cell(`${rec.size} B`);
    cell(new Date(rec.timestamp * 1000).toLocaleString());
    const copyCell = (full) => {
      const td = cell(full.slice(0, 14) + '…');
      td.title = full;
      const b = document.createElement('button');
      b.textContent = 'Copy';
      b.onclick = () => copyText(full);
      td.append(' ', b);
    };
    copyCell(rec.cid);
    copyCell(rec.contentHash);
    const actions = document.createElement('td');
    const btn = (label, fn) => {
      const b = document.createElement('button'); b.textContent = label;
      b.onclick = () => run(() => fn(rec)); actions.append(b);
    };
    btn('Verify', onVerify);
    btn('Download', onDownload);
    btn('Save .enc', onSaveEnc);
    btn('View raw', onViewRaw);
    btn('Check local copy', async (r) => { pendingRec = r; $('localCopy').value = ''; $('localCopy').click(); });
    btn('Remove', onRemove);
    tr.append(actions);
    body.append(tr);
  }
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); status(`Copied: ${text}`, 'ok'); }
  catch { window.prompt('Copy manually (Ctrl+C):', text); }
}
function onViewRaw(rec) {
  const url = `${$('gateway').value.trim().replace(/\/+$/, '')}/ipfs/${rec.cid}`;
  window.open(url, '_blank', 'noopener');
  status(`Opened ${url} - this is exactly what the storage network holds: unreadable ciphertext.`);
}
function askPassphrase(message) {
  return new Promise((resolve) => {
    const dlg = $('passDlg'), input = $('passDlgInput');
    $('passMsg').textContent = message;
    input.value = '';
    const finish = (v) => { if (dlg.open) dlg.close(); resolve(v); };
    $('passForm').onsubmit = (e) => { e.preventDefault(); finish(input.value); };
    $('passCancel').onclick = () => finish(null);
    dlg.oncancel = () => resolve(null);
    dlg.showModal();
    input.focus();
  });
}

async function onVerify(rec) {
  status('Fetching from IPFS and re-hashing…');
  const { ok, hash } = await fetchChecked(rec);
  status(ok ? `PASSED: "${rec.fileName}" matches the on-chain SHA-256 hash.`
            : `FAILED: hash ${hash.slice(0, 18)}… does not match the on-chain record. File was modified or corrupted.`,
         ok ? 'ok' : 'error');
}
async function onDownload(rec) {
  status('Fetching and verifying integrity…');
  const { blob, ok } = await fetchChecked(rec);
  if (!ok) throw new Error('Integrity check FAILED. Download blocked: stored file does not match the on-chain hash.');
  status('Integrity verified. Waiting for passphrase…');
  const pass = await askPassphrase(`Enter the passphrase used to encrypt "${rec.fileName}".`);
  if (pass === null) { status('Download cancelled.'); return; }
  status('Decrypting…');
  save(await decryptBytes(blob, pass), rec.fileName);
  status(`Decrypted and saved "${rec.fileName}".`, 'ok');
}
async function onSaveEnc(rec) {
  save(await ipfsCat($('gateway').value.trim(), rec.cid), rec.fileName.replace(/\s+/g, '_') + '.enc');
  status('Encrypted copy saved. Change it in your own terminal, then click "Check local copy" and select it.');
}
async function onRemove(rec) {
  if (!confirm(`Remove "${rec.fileName}" from your vault? On-chain history stays; the record is flagged inactive.`)) return;
  status('Waiting for wallet confirmation…');
  await chain.removeFile(rec.id);
  await refresh();
  status('Record removed.', 'ok');
}

async function connectFlow() {
  status('Opening MetaMask…');
  const addr = await chain.connect((m) => status(m));
  $('wallet').textContent = `${addr.slice(0, 6)}…${addr.slice(-4)}`;
  $('app').hidden = false;
  await refresh();
  status('Wallet connected.', 'ok');
}
function resetView() { $('app').hidden = true; $('wallet').textContent = ''; }
async function reconnect() {
  if (busy) { location.reload(); return; }
  resetView(); await run(connectFlow);
}
$('connect').onclick = () => run(connectFlow);

$('upload').onclick = () => run(async () => {
  const file = $('file').files[0];
  if (!file) throw new Error('Select a file first.');
  const pass = passphrase();
  status('Encrypting in browser (AES-256-GCM)…');
  const blob = await encryptBytes(new Uint8Array(await file.arrayBuffer()), pass);
  const hash = await sha256Hex(blob);
  status('Uploading ciphertext to IPFS…');
  const cid = await ipfsAdd($('ipfsApi').value.trim(), blob);
  status('Confirm the transaction in your wallet…');
  await chain.registerFile(file.name, cid, hash, blob.length);
  $('file').value = '';
  $('pass').value = '';
  await refresh();
  status(`Stored. CID ${cid}`, 'ok');
});

$('localCopy').onchange = () => run(async () => {
  const f = $('localCopy').files[0];
  if (!f || !pendingRec) return;
  const hash = await sha256Hex(new Uint8Array(await f.arrayBuffer()));
  const ok = hash === pendingRec.contentHash;
  status(ok ? 'PASSED: local copy matches the on-chain hash.'
            : 'FAILED: local copy does NOT match the on-chain hash. It was modified or corrupted.', ok ? 'ok' : 'error');
});

if (window.ethereum) {
  // Only react to changes after the user has connected; never auto-connect on page load
  window.ethereum.on?.('accountsChanged', (acc) => {
    if ($('app').hidden) return;
    if (acc.length) reconnect(); else { resetView(); status('Wallet disconnected. Connect again.'); }
  });
  window.ethereum.on?.('chainChanged', () => { if (!$('app').hidden) reconnect(); });
}
