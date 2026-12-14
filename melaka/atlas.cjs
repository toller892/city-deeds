const { createRooms } = require('../server/rooms.js');
const { createServer } = require('../server/http.js');
const path = require('node:path');
const port = Number(process.env.ATLAS_PORT || 45674);
const server = createServer({
  rooms: createRooms({ gameApi: require('./atlas-map.js').game }),
  indexPath: path.resolve(__dirname, 'atlas.html'),
  tickMs: 3200,
  soundtrack: require('./score.cjs'),
});
server.listen(port, '127.0.0.1', () => console.log('南洋八景 http://127.0.0.1:' + port + '/    MCP /mcp'));
for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => server.close());
