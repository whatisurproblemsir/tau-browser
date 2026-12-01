// Two-hop Tor -> Upstream Exit Proxy local SOCKS5 forwarder.
// Keeps the user's real IP hidden from the exit proxy via Tor, while making
// websites see the upstream exit proxy IP instead of a public Tor exit node.
const net = require('net');
const { isPrivateHost } = require('./userscripts');

function parseUpstreamProxy(raw) {
  const s = String(raw || '').trim();
  if (!s) throw new Error('Upstream proxy URL is required (e.g. socks5://host:1080)');
  const normalized = /^[a-z0-9+.-]+:\/\//i.test(s) ? s : `socks5://${s}`;
  const m = normalized.match(/^([a-z0-9+.-]+):\/\/(.*)$/i);
  if (!m) throw new Error('Invalid upstream proxy URL');
  const proto = m[1].toLowerCase();
  if (proto !== 'socks5' && proto !== 'socks5h' && proto !== 'http') {
    throw new Error(`Unsupported upstream proxy protocol: ${proto} (use socks5:// or http://)`);
  }
  let u;
  try { u = new URL(`http://${m[2]}`); } catch { throw new Error('Invalid upstream proxy URL'); }
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (!host || isPrivateHost(host)) {
    throw new Error('Upstream exit proxy must be a public host/IP (loopback and private LAN addresses are blocked)');
  }
  const port = Number(u.port || (proto === 'http' ? 8080 : 1080));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid upstream proxy port');
  }
  return {
    protocol: proto === 'http' ? 'http' : 'socks5',
    host,
    port,
    username: u.username ? decodeURIComponent(u.username) : '',
    password: u.password ? decodeURIComponent(u.password) : '',
  };
}

function readExact(sock, n, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    const timer = setTimeout(() => { cleanup(); reject(new Error('Proxy handshake timeout')); }, timeoutMs);
    const cleanup = () => {
      clearTimeout(timer);
      sock.off('data', onData);
      sock.off('error', onErr);
      sock.off('close', onClose);
    };
    const onErr = (err) => { cleanup(); reject(err); };
    const onClose = () => { cleanup(); reject(new Error('Socket closed during handshake')); };
    const onData = (buf) => {
      chunks.push(buf);
      total += buf.length;
      if (total >= n) {
        cleanup();
        const full = Buffer.concat(chunks);
        const head = full.subarray(0, n);
        const rest = full.subarray(n);
        if (rest.length) sock.unshift(rest);
        resolve(head);
      }
    };
    sock.on('data', onData);
    sock.on('error', onErr);
    sock.on('close', onClose);
  });
}

function readUntil(sock, delimiter, maxBytes = 8192, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const delimBuf = Buffer.from(delimiter);
    let acc = Buffer.alloc(0);
    const timer = setTimeout(() => { cleanup(); reject(new Error('HTTP proxy header timeout')); }, timeoutMs);
    const cleanup = () => {
      clearTimeout(timer);
      sock.off('data', onData);
      sock.off('error', onErr);
      sock.off('close', onClose);
    };
    const onErr = (err) => { cleanup(); reject(err); };
    const onClose = () => { cleanup(); reject(new Error('Socket closed during HTTP CONNECT')); };
    const onData = (buf) => {
      acc = Buffer.concat([acc, buf]);
      const idx = acc.indexOf(delimBuf);
      if (idx !== -1) {
        cleanup();
        const head = acc.subarray(0, idx + delimBuf.length);
        const rest = acc.subarray(idx + delimBuf.length);
        if (rest.length) sock.unshift(rest);
        resolve(head.toString('latin1'));
      } else if (acc.length > maxBytes) {
        cleanup();
        reject(new Error('HTTP CONNECT response too large'));
      }
    };
    sock.on('data', onData);
    sock.on('error', onErr);
    sock.on('close', onClose);
  });
}

function encodeSocks5Target(host, port) {
  const hostBuf = Buffer.from(host, 'utf8');
  if (hostBuf.length > 255) throw new Error('Target hostname too long');
  const pkt = Buffer.alloc(7 + hostBuf.length);
  pkt[0] = 0x05;
  pkt[1] = 0x01; // CONNECT
  pkt[2] = 0x00;
  pkt[3] = 0x03; // DOMAINNAME
  pkt[4] = hostBuf.length;
  hostBuf.copy(pkt, 5);
  pkt.writeUInt16BE(port, 5 + hostBuf.length);
  return pkt;
}

async function socks5ClientConnect(sock, targetHost, targetPort, { username = '', password = '' } = {}) {
  const methods = username ? Buffer.from([0x05, 0x02, 0x00, 0x02]) : Buffer.from([0x05, 0x01, 0x00]);
  sock.write(methods);
  const greeting = await readExact(sock, 2);
  if (greeting[0] !== 0x05) throw new Error('Invalid SOCKS5 greeting');
  if (greeting[1] === 0x02) {
    if (!username) throw new Error('SOCKS5 upstream requires username/password');
    const u = Buffer.from(username, 'utf8');
    const p = Buffer.from(password || '', 'utf8');
    const auth = Buffer.alloc(3 + u.length + p.length);
    auth[0] = 0x01;
    auth[1] = u.length;
    u.copy(auth, 2);
    auth[2 + u.length] = p.length;
    p.copy(auth, 3 + u.length);
    sock.write(auth);
    const authRes = await readExact(sock, 2);
    if (authRes[1] !== 0x00) throw new Error('SOCKS5 authentication failed');
  } else if (greeting[1] !== 0x00) {
    throw new Error('SOCKS5 auth method rejected');
  }

  sock.write(encodeSocks5Target(targetHost, targetPort));
  const rep = await readExact(sock, 4);
  if (rep[1] !== 0x00) throw new Error(`SOCKS5 connect failed (code ${rep[1]})`);
  const atyp = rep[3];
  if (atyp === 0x01) await readExact(sock, 6);
  else if (atyp === 0x04) await readExact(sock, 18);
  else if (atyp === 0x03) {
    const len = (await readExact(sock, 1))[0];
    await readExact(sock, len + 2);
  }
}

class TorChainServer {
  constructor() {
    this.server = null;
    this.port = null;
    this.torPort = null;
    this.upstream = null;
    this.sockets = new Set();
  }

  async start({ torPort, upstream }) {
    await this.stop();
    if (!torPort || !upstream) throw new Error('Tor port and upstream proxy required');
    this.torPort = torPort;
    this.upstream = upstream;

    this.server = net.createServer((clientSock) => {
      this.sockets.add(clientSock);
      clientSock.once('close', () => this.sockets.delete(clientSock));
      void this._handleClient(clientSock);
    });

    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => {
        this.server.off('error', reject);
        this.port = this.server.address().port;
        resolve();
      });
    });
    return this.port;
  }

  async _handleClient(clientSock) {
    let torSock = null;
    const fail = () => {
      try { if (torSock && !torSock.destroyed) torSock.destroy(); } catch {}
      try { if (!clientSock.destroyed) clientSock.destroy(); } catch {}
    };
    try {
      const hdr = await readExact(clientSock, 2);
      if (hdr[0] !== 0x05) return fail();
      const nMethods = hdr[1];
      await readExact(clientSock, nMethods);
      clientSock.write(Buffer.from([0x05, 0x00]));

      const req = await readExact(clientSock, 4);
      if (req[0] !== 0x05 || req[1] !== 0x01) {
        clientSock.end(Buffer.from([0x05, 0x07, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
        return;
      }
      const atyp = req[3];
      let targetHost = '';
      if (atyp === 0x01) {
        const ip = await readExact(clientSock, 4);
        targetHost = `${ip[0]}.${ip[1]}.${ip[2]}.${ip[3]}`;
      } else if (atyp === 0x03) {
        const len = (await readExact(clientSock, 1))[0];
        targetHost = (await readExact(clientSock, len)).toString('utf8');
      } else if (atyp === 0x04) {
        const ip6 = await readExact(clientSock, 16);
        const groups = [];
        for (let i = 0; i < 16; i += 2) groups.push(ip6.readUInt16BE(i).toString(16));
        targetHost = groups.join(':');
      } else {
        return fail();
      }
      const portBuf = await readExact(clientSock, 2);
      const targetPort = portBuf.readUInt16BE(0);
      if (!this.torPort || !this.upstream) return fail();

      // Hop 1: Connect through local Tor SOCKS5 to the upstream exit proxy
      torSock = net.connect({ host: '127.0.0.1', port: this.torPort });
      this.sockets.add(torSock);
      torSock.once('close', () => this.sockets.delete(torSock));
      await new Promise((resolve, reject) => {
        torSock.once('connect', resolve);
        torSock.once('error', reject);
      });
      await socks5ClientConnect(torSock, this.upstream.host, this.upstream.port);

      // Hop 2: Ask upstream exit proxy to connect to the final target
      if (this.upstream.protocol === 'socks5') {
        await socks5ClientConnect(torSock, targetHost, targetPort, {
          username: this.upstream.username,
          password: this.upstream.password,
        });
      } else {
        const authHdr = this.upstream.username
          ? `Proxy-Authorization: Basic ${Buffer.from(`${this.upstream.username}:${this.upstream.password}`).toString('base64')}\r\n`
          : '';
        const hostFmt = targetHost.includes(':') ? `[${targetHost}]` : targetHost;
        torSock.write(`CONNECT ${hostFmt}:${targetPort} HTTP/1.1\r\nHost: ${hostFmt}:${targetPort}\r\n${authHdr}Proxy-Connection: Keep-Alive\r\n\r\n`);
        const resp = await readUntil(torSock, '\r\n\r\n');
        if (!/^HTTP\/1\.[01]\s+200\b/i.test(resp)) {
          throw new Error('Upstream HTTP CONNECT rejected');
        }
      }

      if (clientSock.destroyed || torSock.destroyed) return fail();
      clientSock.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
      clientSock.on('error', fail);
      torSock.on('error', fail);
      clientSock.pipe(torSock);
      torSock.pipe(clientSock);
    } catch {
      try {
        if (!clientSock.destroyed) clientSock.end(Buffer.from([0x05, 0x05, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
      } catch {}
      fail();
    }
  }

  async stop() {
    this.port = null;
    this.torPort = null;
    this.upstream = null;
    for (const s of this.sockets) {
      try { s.destroy(); } catch {}
    }
    this.sockets.clear();
    if (this.server) {
      const srv = this.server;
      this.server = null;
      await new Promise((resolve) => srv.close(() => resolve()));
    }
  }
}

module.exports = { TorChainServer, parseUpstreamProxy };
