# VaultChain

A local encrypted file vault built with browser cryptography, IPFS and an Ethereum-compatible smart contract. Files are encrypted before upload, and their encrypted SHA-256 hashes and storage references are registered through MetaMask.

VaultChain is an educational cybersecurity and blockchain prototype. It demonstrates confidentiality, tamper detection, wallet-signed registration and owner-only removal on a local test network.

## How it works

```text
File + passphrase
       |
       v
Browser: PBKDF2 -> AES-256-GCM -> SHA-256 of encrypted blob
       |                                  |
       v                                  v
IPFS stores ciphertext            MetaMask signs registration
       |                                  |
       +---- returns CID -----------------+
                                          v
                             Ganache / VaultChain contract
                             owner, name, CID, hash, size, time
```

On download, the browser retrieves the encrypted bytes, compares their SHA-256 digest with the registered hash, asks for the passphrase and decrypts locally. A mismatch blocks decryption. A wrong passphrase or invalid GCM authentication tag causes decryption to fail.

## Features

- MetaMask connection with Ganache network switching and contract checks.
- AES-256-GCM encryption using a passphrase-derived key.
- PBKDF2-SHA-256 with 250,000 iterations, a random 16-byte salt and a random 12-byte IV.
- IPFS upload with local pinning and CIDv1 references.
- Per-wallet file listing, digest verification and verified download.
- Raw ciphertext inspection, CID/hash copying and encrypted `.enc` downloads.
- Local tamper checks without an upload or blockchain transaction.
- Owner-only soft deletion enforced by the contract.
- Explicit transaction nonce selection, a gas margin and a confirmation timeout.

## Technology

| Layer | Implementation |
| --- | --- |
| Interface | HTML, CSS and JavaScript modules |
| Cryptography | Browser Web Crypto API |
| Contract | Solidity; solc 0.8.26 targeting Paris EVM |
| Wallet integration | ethers.js 6.13.4 and MetaMask |
| Local blockchain | Ganache 7.9.2, chain ID 1337 |
| Storage | IPFS Kubo |
| Static server | http-server 14.1.1 |
| Tests | Node.js test runner and in-memory Ganache |

## Prerequisites

Install these on the same computer:

1. [Node.js](https://nodejs.org/en/download) 20 or newer, with npm; Node.js 24 was used during development.
2. [IPFS Kubo](https://docs.ipfs.tech/install/command-line/), with `ipfs` on your PATH.
3. [MetaMask](https://metamask.io/download/) in the browser that will open the app.
4. Git, if cloning from GitHub.

Ganache, ethers, the Solidity compiler and the web server are installed as project dependencies. Ganache Desktop, a public testnet faucet and real ETH are not required.

## Install

```sh
git clone https://github.com/WarMachine108/VaultChain.git
cd VaultChain
npm install
npm test
```

On Windows PowerShell, use `npm.cmd` in place of `npm` if execution policy blocks `npm.ps1`.

Installation runs `scripts/vendor.js`, which copies the ethers browser bundle into `frontend/lib`. Deployment creates `frontend/js/config.js`. Both files are generated locally and excluded from Git.

## Start on Windows

After installing dependencies, double-click **Start VaultChain.cmd** in the repository root.

The launcher opens or reuses three service terminals for Ganache, IPFS and the website. It initializes a new IPFS repository if needed, adds the local website origins when starting a stopped node, deploys the contract if no valid deployment exists, and opens [localhost:8000](http://localhost:8000).

Use the browser containing MetaMask. Keep the three service terminals running. Wallet permissions and transaction confirmations still require your interaction.

The launcher preserves existing IPFS configuration entries. Review existing network bindings and allowed origins before using a node outside a trusted local development environment.

## Start manually

Run commands from the repository root. Only the chain, IPFS daemon and website server stay running; deployment is a command that finishes.

### 1. Start Ganache

```sh
npm run chain
```

Leave it running. Its output lists funded test accounts and their private keys.

### 2. Deploy the contract

In another terminal:

```sh
npm run deploy
```

This compiles `contracts/VaultChain.sol`, deploys using Ganache account 0 and writes the contract address, chain ID and ABI to `frontend/js/config.js`. Running deployment again creates a new contract with a separate empty registry.

### 3. Configure and start IPFS

Initialize once; skip this if your node is already initialized:

```sh
ipfs init
```

With the daemon stopped, allow the frontend origins. In **Windows PowerShell**, use:

```powershell
ipfs --% config --json API.HTTPHeaders.Access-Control-Allow-Origin "[\"http://localhost:8000\",\"http://127.0.0.1:8000\"]"
ipfs --% config --json API.HTTPHeaders.Access-Control-Allow-Methods "[\"GET\",\"POST\",\"PUT\"]"
```

In **Bash**, use:

```sh
ipfs config --json API.HTTPHeaders.Access-Control-Allow-Origin '["http://localhost:8000","http://127.0.0.1:8000"]'
ipfs config --json API.HTTPHeaders.Access-Control-Allow-Methods '["GET","POST","PUT"]'
```

These manual commands set the listed header values; preserve any other origins you deliberately need. Then start the daemon:

```sh
ipfs daemon
```

### 4. Serve the website

```sh
npm run serve
```

Open [http://localhost:8000](http://localhost:8000), rather than opening `index.html` as a local file.

| Service | Local endpoint |
| --- | --- |
| Website | `http://localhost:8000` |
| Ganache RPC | `http://127.0.0.1:8545` |
| IPFS API | `http://127.0.0.1:5001` |
| IPFS gateway | `http://127.0.0.1:8080` |

## MetaMask setup

1. Complete MetaMask's initial wallet setup. A separate development browser profile helps separate test accounts from personal accounts.
2. Import the private key numbered `(0)` in the running Ganache terminal through MetaMask's account import flow. Copy the private key, not the wallet address.
3. Add or select this network:

   | Setting | Value |
   | --- | --- |
   | Name | Ganache Local |
   | RPC URL | `http://127.0.0.1:8545` |
   | Chain ID | `1337` |
   | Currency | ETH |
   | Block explorer | Leave blank |

4. Select the imported, funded test account, click **Connect MetaMask** on the website and approve account access.

The app may request adding or switching to Ganache automatically. The deterministic Ganache keys are publicly predictable development keys: never use these accounts for real funds. Your file passphrase is separate from the wallet private key, recovery phrase and MetaMask unlock password.

Connecting requests account access; it does not sign a login challenge. Registration and removal are signed transactions.

## Demonstration

1. Connect the imported wallet and select a small, non-sensitive file.
2. Enter a strong passphrase, click **Encrypt & store**, and approve the transaction.
3. Inspect the CID, encrypted size and hash in the file table. Hover or copy to see full values.
4. Use **View raw** to inspect the ciphertext. A browser may download it instead of displaying it.
5. Click **Verify** to check the downloaded encrypted bytes against the registered digest.
6. Click **Download**, enter a wrong passphrase to demonstrate rejection, then retry with the correct one.
7. Use **Save .enc** and **Check local copy** for the tamper test below.
8. Click **Remove** and confirm the owner-signed soft deletion.

### Tamper test

Save the `.enc` download and preserve it unchanged. Make a duplicate and append one byte. Example for PowerShell, replacing the filename:

```powershell
$original = "$env:USERPROFILE\Downloads\demo.txt.enc"
$tampered = "$env:USERPROFILE\Downloads\demo-tampered.txt.enc"
Copy-Item -LiteralPath $original -Destination $tampered
$stream = [System.IO.File]::Open($tampered, [System.IO.FileMode]::Append)
try { $stream.WriteByte(120) } finally { $stream.Dispose() }
```

Select the modified copy with **Check local copy**: it should show **FAILED**. Select the untouched `.enc`: it should show **PASSED**. The original plaintext document will not match because the registry hashes the encrypted blob.

## Tests

```sh
npm test
```

The suite contains 11 tests across two files:

- `test/vaultchain.test.js`: registration, invalid fields, owner separation, hash comparison, owner-only removal, AES-GCM rejection cases, a known SHA-256 vector and an integrated flow.
- `test/transactions.test.js`: current nonce selection and gas margin, failed estimation without submission, and consecutive registration/removal transactions.

The integrated storage test uses an in-memory Map instead of IPFS. These tests do not automate a real MetaMask/browser/IPFS session. Rehearse the real flow separately.

## Project layout

```text
contracts/VaultChain.sol      File registry and owner-only removal
frontend/index.html          Interface and passphrase dialog
frontend/js/app.js           Application workflow and status messages
frontend/js/boot.js          Startup failure notice
frontend/js/crypto.js        Key derivation, encryption, decryption and hashing
frontend/js/ipfs.js          Encrypted upload and retrieval
frontend/js/web3.js          Wallet and contract integration
frontend/js/transactions.js  Nonce, gas and confirmation handling
scripts/compile.js           ABI and bytecode compilation
scripts/deploy.js            Deployment and frontend configuration
scripts/vendor.js            Local ethers browser bundle
scripts/start-local.ps1      Windows service launcher
Start VaultChain.cmd         Double-click Windows entry point
test/                       Contract, cryptography and transaction tests
```

## Security model and limitations

- **Confidentiality:** only ciphertext is uploaded by the application. A compromised browser or weak passphrase can still expose contents.
- **Integrity:** a digest match establishes consistency with the registered encrypted bytes. It does not prove document truth, legal ownership or malware safety.
- **Authorization:** the contract restricts removal to the registering wallet. Possessing ciphertext and the correct passphrase permits decryption independently of wallet ownership.
- **Public metadata:** filenames, encrypted sizes, CIDs, hashes, owner addresses and timestamps are readable on chain.
- **Retention:** removal marks a record inactive; it does not erase blockchain history or unpin IPFS content.
- **Availability:** a local pin is not a guarantee of independent replicas or continuous availability.
- **Local state:** the current Ganache command does not persist its database. Restarting it resets the chain; redeploy and register demo files again.
- **Key recovery:** lost passphrases cannot be recovered. The eight-character minimum is input validation, not a guarantee of passphrase strength.
- **File handling:** the browser processes whole files in memory. Upload size limits, file-type policies and malware scanning are not implemented.
- **Maintenance:** dependency advisories need review before use beyond a lab. Do not blindly run `npm audit fix --force`.

No completed penetration test, OWASP audit, packet capture or security certification is claimed. Potential extensions include encrypted sharing, encrypted filenames, independent pinning, stronger upload controls and public testnet deployment after further review.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `npm` or `ipfs` not found | Install the tool, add it to PATH and reopen the terminal. |
| Contract not found | Keep Ganache running, run `npm run deploy`, then refresh. |
| Empty wallet balance | Select a Ganache-imported account on chain 1337. |
| IPFS request fails | Check daemon status, API/gateway URLs and allowed origins. |
| Wallet request already pending | Open MetaMask and resolve the existing request before retrying. |
| Wrong nonce after a chain reset | Cancel stale requests, clear activity and nonce data for the local demo account in MetaMask, then reconnect. |
| Confirmation timeout | Check MetaMask Activity and Ganache before retrying; the transaction may still be pending. |
| Native Ganache binding warning | Ganache can fall back to JavaScript; check the test result rather than treating the warning alone as a failure. |

## Contributors

- Usaid Khan — contract authorization, deployment and wallet integration.
- Tanmay Malhotra — cryptography, key handling and encrypted storage.
- Tanmay Agarwal — frontend integration, testing and documentation.
