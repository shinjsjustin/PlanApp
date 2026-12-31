'use strict';

const request = require('supertest');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const app = require('../../src/server');
const pool = require('../../src/db/db');
const { assertTestDatabase } = require('../helpers/db');

/**
 * The registration and login endpoints — the door into everything else.
 *
 * ShinPlan is invitation only: registration is closed and answers 403, and
 * accounts are created by hand in the database. Login is the template's route,
 * kept as it was; its accounts are seeded straight into `users` here.
 *
 * Unlike every other suite here, these tests cannot run inside a rolled-back
 * transaction: `auth.js` reads through the pool rather than the unit of work,
 * and the seeded rows commit on their own connection. Every account is
 * created under a prefix unique to the run and deleted afterwards instead.
 */

const RUN_PREFIX = `auth-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const emailFor = (name) => `${RUN_PREFIX}-${name}@example.test`;

const PASSWORD = 'a-real-enough-password';

const register = (body) => request(app).post('/api/auth/register').send(body);

// The limiter counts per address and outlives a test, so each test logs in from
// its own. supertest connects over loopback, which makes the header count.
let addressCount = 0;
const nextAddress = () => `198.51.100.${(addressCount += 1)}`;

let address;

const login = (body, forwardedFor = address) =>
    request(app).post('/api/auth/login').set('X-Forwarded-For', forwardedFor).send(body);

const userRow = async (email) => {
    const [rows] = await pool.execute(
        'SELECT id, name, email, password, access_level FROM users WHERE email = ?',
        [email]
    );

    return rows[0] ?? null;
};

beforeAll(() => {
    assertTestDatabase();
});

beforeEach(() => {
    address = nextAddress();
});

afterEach(() => {
    jest.restoreAllMocks();
});

afterAll(async () => {
    await pool.execute('DELETE FROM users WHERE email LIKE ?', [`${RUN_PREFIX}-%`]);
    await pool.end();
});

const SIGNUP_CLOSED = { error: 'Signup is closed. ShinPlan is invitation only.' };

const refusal = (error) => ({ success: false, data: null, error });

const BAD_LOGIN = refusal('Email or password is incorrect');
const TOO_MANY = refusal('Too many failed logins. Try again in 15 minutes.');

const seedUser = async (email, accessLevel = 1) => {
    const hash = await bcrypt.hash(PASSWORD, 10);
    await pool.execute(
        'INSERT INTO users (name, email, password, access_level) VALUES (?, ?, ?, ?)',
        ['Drone Builder', email, hash, accessLevel]
    );
};

describe('POST /api/auth/register', () => {
    test('answers 403 and creates no account for a full valid body', async () => {
        // Arrange
        const email = emailFor('closed');

        // Act
        const response = await register({ name: 'Drone Builder', email, password: PASSWORD });

        // Assert
        expect(response.status).toBe(403);
        expect(response.body).toEqual(SIGNUP_CLOSED);
        expect(await userRow(email)).toBeNull();
    });

    test('answers the same 403 for an empty body', async () => {
        // Act
        const response = await register({});

        // Assert
        expect(response.status).toBe(403);
        expect(response.body).toEqual(SIGNUP_CLOSED);
    });
});

describe('POST /api/auth/login', () => {
    test('returns a token carrying the id and access level isAuth reads', async () => {
        // Arrange
        const email = emailFor('login');
        await seedUser(email);
        const stored = await userRow(email);

        // Act
        const response = await login({ email, password: PASSWORD });

        // Assert
        expect(response.status).toBe(200);

        const payload = jwt.verify(response.body.token, process.env.JWT_SECRET);
        expect(payload).toMatchObject({ id: stored.id, email, access: 1 });
    });

    test.each([
        ['no password', { email: 'a@example.test' }],
        ['no email', { password: PASSWORD }],
        ['a password that is not a string', { email: 'a@example.test', password: 12345 }],
        ['an email that is not a string', { email: ['a@example.test'], password: PASSWORD }],
    ])('answers 400 for %s and does not count it', async (_name, body) => {
        for (let i = 0; i < 11; i += 1) {
            const response = await login(body);

            expect(response.status).toBe(400);
            expect(response.body).toEqual(refusal('email and password are required'));
        }
    });

    test('answers an unknown email and a wrong password alike, with one compare each', async () => {
        // Arrange
        const email = emailFor('wrong-password');
        await seedUser(email);
        const compare = jest.spyOn(bcrypt, 'compare');

        // Act
        const unknown = await login({ email: emailFor('nobody'), password: PASSWORD });
        const unknownCompares = compare.mock.calls.length;
        const wrong = await login({ email, password: 'not-the-password' });

        // Assert
        expect(unknown.status).toBe(401);
        expect(wrong.status).toBe(401);
        expect(unknown.body).toEqual(BAD_LOGIN);
        expect(wrong.body).toEqual(BAD_LOGIN);
        expect(unknownCompares).toBe(1);
        expect(compare).toHaveBeenCalledTimes(2);
        // The dummy hash costs what a real one does, so timing tells nothing.
        expect(bcrypt.getRounds(compare.mock.calls[0][1])).toBe(10);
    });

    test('answers 429 after 10 failures, whatever the caller forges', async () => {
        // Arrange
        const email = emailFor('limited');
        await seedUser(email);
        for (let i = 0; i < 10; i += 1) {
            await login({ email, password: 'not-the-password' });
        }
        const compare = jest.spyOn(bcrypt, 'compare');

        // Act
        const limited = await login({ email, password: PASSWORD });
        const forged = await login(
            { email, password: PASSWORD },
            `203.0.113.1, 203.0.113.2, ${address}`
        );

        // Assert
        expect(limited.status).toBe(429);
        expect(limited.body).toEqual(TOO_MANY);
        expect(forged.status).toBe(429);
        expect(compare).not.toHaveBeenCalled();

        const elsewhere = await login({ email, password: PASSWORD }, nextAddress());
        expect(elsewhere.status).toBe(200);
    });

    test('gives 200 to 15 good logins in a row', async () => {
        const email = emailFor('repeat');
        await seedUser(email);

        for (let i = 0; i < 15; i += 1) {
            expect((await login({ email, password: PASSWORD })).status).toBe(200);
        }
    });

    test('lets exactly 10 of 20 parallel wrong passwords be tried', async () => {
        const email = emailFor('burst');
        await seedUser(email);

        const responses = await Promise.all(
            Array.from({ length: 20 }, () => login({ email, password: 'not-the-password' }))
        );

        const statuses = responses.map((response) => response.status).sort();
        expect(statuses).toEqual([...Array(10).fill(401), ...Array(10).fill(429)]);
    });

    test('answers 403 with no token for an unapproved account and does not count it', async () => {
        const email = emailFor('unapproved');
        await seedUser(email, 0);

        for (let i = 0; i < 11; i += 1) {
            const response = await login({ email, password: PASSWORD });

            expect(response.status).toBe(403);
            expect(response.body).toEqual(refusal('This account is not approved yet'));
        }
    });
});
