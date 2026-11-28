// Classic script: warns if the main module failed to load (the button would otherwise look dead)
setTimeout(() => {
  if (window.__vaultLoaded) return;
  const el = document.getElementById('status');
  el.textContent = 'App script failed to load. Press F12 and read the console error. Open http://localhost:8000 (not the file directly) and run "npm run deploy" so js/config.js exists.';
  el.className = 'error';
}, 1500);
