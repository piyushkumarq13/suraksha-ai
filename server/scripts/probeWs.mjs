import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { io } = require('C:/Users/piyus/OneDrive/Desktop/Suraksha3/client/node_modules/socket.io-client');

function probe(label, url) {
  return new Promise((resolve) => {
    const t = setTimeout(() => { s.close(); resolve(`${label}: TIMEOUT (no connect/error)`); }, 5000);
    const s = io(url, { transports: ['websocket'], timeout: 4000, reconnection: false });
    s.on('connect', () => { clearTimeout(t); console.log(`${label}: CONNECTED ✓ (id ${s.id})`); s.close(); resolve(true); });
    s.on('connect_error', (err) => { clearTimeout(t); console.log(`${label}: connect_error ✗ -> ${err.message}`); s.close(); resolve(false); });
  });
}

await probe('DIRECT  :4000', 'http://localhost:4000');
await probe('PROXY   :5174 (vite)', 'http://localhost:5174');
