'use strict';

const jwt = require('jsonwebtoken');
const request = require('supertest');

const app = require('../../src/server');
const pool = require('../../src/db/db');
const isAuth = require('../../src/middleware/isAuth');
const { bindConnection, unbindConnection } = require('../../src/db/unitOfWork');
const { useTransaction, createTestUser } = require('../helpers/db');
const { authHeaderFor } = require('../helpers/auth');

const getConn = useTransaction();

const NULL_TOKEN = 'Token is NULL';
const INVALID_TOKEN = 'Token is INVALID';
const NOT_APPROVED = 'Account is not approved';

const refusal = (text) => ({ success: false, data: null, error: text, message: text });

const sign = (payload, options = { expiresIn: '1h' }, secret = process.env.JWT_SECRET) =>
    jwt.sign(payload, secret, options);

const getProjects = (header) => {
    const call = request(app).get('/api/projects');
    if (header) call.set('Authorization', header);
    return call;
};

const expectRefusal = (response, text) => {
    expect(response.status).toBe(401);
    expect(response.body).toEqual(refusal(text));
};

/** A connection whose every statement fails, as a lost database would. */
const failingConnection = () => ({
    execute: jest.fn().mockRejectedValue(new Error('database is down')),
    query: jest.fn().mockRejectedValue(new Error('database is down')),
});

describe('isAuth refuses a bad token with 401', () => {
    test('when the token is missing', async () => {
        const response = await getProjects();

        expectRefusal(response, NULL_TOKEN);
    });

    test.each([
        ['garbage', () => 'not-a-token'],
        ['signed with another secret', (id) => sign({ id, access: 1 }, { expiresIn: '1h' }, 'other-secret')],
        ['expired', (id) => sign({ id, access: 1 }, { expiresIn: -60 })],
        ['a purpose token', (id) => sign({ id, access: 1, purpose: 'oauth' })],
        ['without an access field', (id) => sign({ id })],
        ['with a non-numeric access', (id) => sign({ id, access: '1' })],
    ])('when the token is %s', async (_name, makeToken) => {
        const userId = await createTestUser(getConn());

        const response = await getProjects(`Bearer ${makeToken(userId)}`);

        expectRefusal(response, INVALID_TOKEN);
    });
});

describe('isAuth refuses an unapproved account with 401', () => {
    test('when the token carries access 0', async () => {
        const userId = await createTestUser(getConn());

        const response = await getProjects(authHeaderFor(userId, { access: 0 }));

        expectRefusal(response, NOT_APPROVED);
    });

    test("when the account's access_level has dropped to 0", async () => {
        const userId = await createTestUser(getConn(), { accessLevel: 0 });

        const response = await getProjects(authHeaderFor(userId));

        expectRefusal(response, NOT_APPROVED);
    });

    test('when the account is gone', async () => {
        const userId = await createTestUser(getConn());
        await getConn().execute('DELETE FROM users WHERE id = ?', [userId]);

        const response = await getProjects(authHeaderFor(userId));

        expectRefusal(response, NOT_APPROVED);
    });
});

describe('isAuth and the database', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('lets an approved account through with 200', async () => {
        const userId = await createTestUser(getConn());

        const response = await getProjects(authHeaderFor(userId));

        expect(response.status).toBe(200);
    });

    test('refuses a bad token without reading the database', async () => {
        const connection = failingConnection();
        bindConnection(connection);

        const response = await getProjects('Bearer not-a-token');

        expectRefusal(response, INVALID_TOKEN);
        expect(connection.execute).not.toHaveBeenCalled();
        expect(connection.query).not.toHaveBeenCalled();
    });

    test('passes a failed account lookup to next instead of refusing the token', async () => {
        bindConnection(failingConnection());
        const req = { headers: { authorization: authHeaderFor(1) } };
        const next = jest.fn();

        await isAuth(req, {}, next);

        expect(next).toHaveBeenCalledTimes(1);
        expect(next).toHaveBeenCalledWith(new Error('database is down'));
    });

    test('releases its connection before calling next', async () => {
        const events = [];
        unbindConnection();
        jest.spyOn(pool, 'getConnection').mockResolvedValue({
            execute: async () => [[{ access_level: 1 }]],
            release: () => events.push('release'),
        });
        const req = { headers: { authorization: authHeaderFor(1) } };

        await isAuth(req, {}, () => events.push('next'));

        expect(events).toEqual(['release', 'next']);
        expect(req.user).toMatchObject({ id: 1, access: 1 });
    });
});
