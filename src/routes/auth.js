const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db/db');
const { errorEnvelope } = require('../middleware/respond');
const { clientAddress } = require('../lib/clientAddress');
const { createLoginLimiter } = require('../lib/loginLimiter');

const router = express.Router();
const loginLimiter = createLoginLimiter();

const BCRYPT_COST = 10;
// Compared against when the email is unknown, so that answer takes as long as a
// wrong password and doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('no account has this password', BCRYPT_COST);
const MIN_APPROVED_LEVEL = 1;

const refuse = (res, status, message) => res.status(status).json(errorEnvelope(message));

// `failed` marks the outcomes that count against the guess limit.
const checkCredentials = async (email, password) => {
    const [rows] = await db.execute('SELECT * FROM users WHERE email = ?', [email]);
    const user = rows[0];

    const isValidPassword = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
    return { user, failed: !user || !isValidPassword };
};

// POST /api/auth/register
// Signup is closed: accounts are created by hand in the database.
router.post('/register', (req, res) => {
    res.status(403).json({ error: 'Signup is closed. ShinPlan is invitation only.' });
});

// POST /api/auth/login
// Validates credentials and returns a signed JWT.
// Body: { email, password }
// Returns 200 + { token } on success.
router.post('/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
        return refuse(res, 400, 'email and password are required');
    }

    try {
        const outcome = await loginLimiter.attempt(clientAddress(req), () =>
            checkCredentials(email, password)
        );

        if (!outcome) {
            return refuse(res, 429, 'Too many failed logins. Try again in 15 minutes.');
        }
        if (outcome.failed) {
            return refuse(res, 401, 'Email or password is incorrect');
        }

        const { user } = outcome;
        if (user.access_level < MIN_APPROVED_LEVEL) {
            return refuse(res, 403, 'This account is not approved yet');
        }

        // TODO: JWT_SECRET must be set in .env
        // TODO: Add/remove JWT payload fields to match your user schema
        const token = jwt.sign(
            { email: user.email, id: user.id, access: user.access_level },
            process.env.JWT_SECRET,
            { expiresIn: '8h' }
        );

        res.status(200).json({ message: 'Login successful', token });
    } catch (err) {
        console.error('Login error:', err);
        res.status(500).json({ error: 'An error occurred during login' });
    }
});

module.exports = router;
