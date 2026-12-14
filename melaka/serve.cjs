// Isolated local preview. The production room database, domain and MCP remain untouched.
const { createRooms } = require('../server/rooms.js');
const { createServer } = require('../server/http.js');
const { game } = require('./map.js');
const path = require('node:path');
const port = Number(process.env.MELAKA_PORT || 45672);
if (!Number.isInteger(port) || port < 1 || port > 65534) throw Error('Invalid MELAKA_PORT');
const server = createServer({
  rooms: createRooms({ gameApi: game }),
  indexPath: path.resolve(__dirname, 'index.html'),
  soundtrack: require('./score.cjs'),
  tickMs: 2600,
});
server.listen(port, '127.0.0.1', () => console.log('马六甲河畔 http://127.0.0.1:' + port + '/    MCP /mcp'));
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => server.close());
// Keep the original 64-stop board and all its rooms on a separate origin.
const full = createServer({ rooms: createRooms({}) });
full.on('error', (err) => console.warn('原版全图服务未启动。', err.code));
full.listen(port + 1, '127.0.0.1', () => console.log('64 格原版 http://127.0.0.1:' + (port + 1) + '/'));
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => full.close());
