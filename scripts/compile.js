import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import solc from 'solc';

export function compile() {
  const path = new URL('../contracts/VaultChain.sol', import.meta.url);
  const input = {
    language: 'Solidity',
    sources: { 'VaultChain.sol': { content: readFileSync(path, 'utf8') } },
    settings: {
      evmVersion: 'paris',
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
    }
  };
  const out = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = (out.errors || []).filter((e) => e.severity === 'error');
  if (errors.length) throw new Error(errors.map((e) => e.formattedMessage).join('\n'));
  const c = out.contracts['VaultChain.sol'].VaultChain;
  return { abi: c.abi, bytecode: '0x' + c.evm.bytecode.object };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { abi, bytecode } = compile();
  console.log(`Compiled OK: ${abi.length} ABI entries, ${(bytecode.length - 2) / 2} bytes of bytecode`);
}
