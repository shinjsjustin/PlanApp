'use strict';

const { clientAddress } = require('../../src/lib/clientAddress');

const request = (remoteAddress, forwarded) => ({
    socket: { remoteAddress },
    headers: forwarded === undefined ? {} : { 'x-forwarded-for': forwarded },
});

describe('clientAddress', () => {
    test.each([
        ['a direct caller ignores its own header', '203.0.113.5', '198.51.100.1', '203.0.113.5'],
        ['IPv4 loopback takes the last entry', '127.0.0.1', '1.1.1.1, 198.51.100.2', '198.51.100.2'],
        ['IPv6 loopback takes the last entry', '::1', '2001:db8::7', '2001:db8::7'],
        ['mapped loopback takes the last entry', '::ffff:127.0.0.1', '198.51.100.3', '198.51.100.3'],
        ['a mapped socket address is plain IPv4', '::ffff:203.0.113.6', undefined, '203.0.113.6'],
        ['a mapped forwarded entry is plain IPv4', '127.0.0.1', '::ffff:1.2.3.4', '1.2.3.4'],
        ['no header keeps the socket address', '127.0.0.1', undefined, '127.0.0.1'],
        ['an invalid last entry keeps the socket address', '127.0.0.1', '198.51.100.4, junk', '127.0.0.1'],
    ])('%s', (_name, remoteAddress, forwarded, expected) => {
        expect(clientAddress(request(remoteAddress, forwarded))).toBe(expected);
    });
});
