'use strict';

const net = require('net');

const MAPPED_PREFIX = '::ffff:';

const toPlainIPv4 = (address) => {
    const tail = address.slice(MAPPED_PREFIX.length);
    return address.startsWith(MAPPED_PREFIX) && net.isIPv4(tail) ? tail : address;
};

const isLoopback = (address) => address === '::1' || address.startsWith('127.');

/**
 * The address a request came from. A loopback socket means nginx, so nginx must
 * send `X-Forwarded-For $proxy_add_x_forwarded_for`: it appends the peer it saw
 * as the last entry, and every earlier entry is the caller's own, forgeable text.
 */
const clientAddress = (req) => {
    const socketAddress = toPlainIPv4(req.socket.remoteAddress ?? '');
    if (!isLoopback(socketAddress)) return socketAddress;

    const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim();
    return net.isIP(forwarded) ? toPlainIPv4(forwarded) : socketAddress;
};

module.exports = { clientAddress };
