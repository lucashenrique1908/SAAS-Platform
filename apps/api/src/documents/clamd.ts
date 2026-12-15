import { createConnection } from 'node:net';
import type { MalwareScanner } from './quarantine.js';

export const localScanner: MalwareScanner = {
  scan(content) {
    return new Promise((resolve) => {
      const socket = createConnection({ host: '127.0.0.1', port: 3310 });
      let reply = '';
      function finish(result: 'clean' | 'infected' | 'unknown') {
        socket.destroy();
        resolve(result);
      }
      socket.setTimeout(8000, () => finish('unknown'));
      socket.once('error', () => finish('unknown'));
      socket.once('close', () => finish('unknown'));
      socket.on('data', (data: Buffer) => {
        reply += data.toString('utf8');
        if (reply.length > 1024) return finish('unknown');
        if (reply.includes('\0'))
          finish(
            reply === 'stream: OK\0'
              ? 'clean'
              : reply.endsWith(' FOUND\0')
                ? 'infected'
                : 'unknown',
          );
      });
      socket.once('connect', () => {
        socket.write('zINSTREAM\0');
        for (let offset = 0; offset < content.length; offset += 65536) {
          const block = content.subarray(offset, offset + 65536);
          const length = Buffer.alloc(4);
          length.writeUInt32BE(block.length);
          socket.write(length);
          socket.write(block);
        }
        socket.write(Buffer.alloc(4));
      });
    });
  },
};
