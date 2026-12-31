const jwt = require('jsonwebtoken');

const { withConnection } = require('../db/unitOfWork');
const { errorEnvelope } = require('./respond');

const APPROVED_ACCESS_LEVEL = 1;
const INVALID_TOKEN = 'Token is INVALID';
const NOT_APPROVED = 'Account is not approved';

// 401 is the only status the client treats as "log in again".
const refuse = (res, text) => res.status(401).json({ ...errorEnvelope(text), message: text });

const readToken = (token) => {
    try {
        return jwt.verify(token, process.env.JWT_SECRET);
    } catch {
        return null;
    }
};

const readAccessLevel = (userId) =>
    withConnection(async (connection) => {
        const [rows] = await connection.execute('SELECT access_level FROM users WHERE id = ?', [userId]);
        return rows[0]?.access_level;
    });

// Validates the Bearer JWT on every protected request.
// Attaches the decoded payload to req.user so route handlers can read it.
const isAuth = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return refuse(res, 'Token is NULL');

    const user = readToken(token);
    // A purpose claim marks a single-use token (e.g. OAuth state), never a login.
    if (!user || user.purpose || typeof user.access !== 'number') return refuse(res, INVALID_TOKEN);
    if (user.access < APPROVED_ACCESS_LEVEL) return refuse(res, NOT_APPROVED);

    // The token can outlive the approval, so the account is checked as it is now.
    let accessLevel;
    try {
        accessLevel = await readAccessLevel(user.id);
    } catch (err) {
        return next(err);
    }
    if (!(accessLevel >= APPROVED_ACCESS_LEVEL)) return refuse(res, NOT_APPROVED);

    req.user = user;
    next();
};

module.exports = isAuth;
