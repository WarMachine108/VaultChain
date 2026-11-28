import { copyFileSync, mkdirSync } from 'node:fs';
const src = new URL('../node_modules/ethers/dist/ethers.umd.min.js', import.meta.url);
mkdirSync(new URL('../frontend/lib/', import.meta.url), { recursive: true });
copyFileSync(src, new URL('../frontend/lib/ethers.umd.min.js', import.meta.url));
console.log('Vendored ethers.umd.min.js into frontend/lib');
