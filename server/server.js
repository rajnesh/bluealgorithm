/* Bridge auth and user management server */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-bridge-jwt-secret-change-me';
const ENCRYPTION_KEY = crypto
    .createHash('sha256')
    .update(process.env.USER_DATA_KEY || 'dev-bridge-user-key-change-me')
    .digest();
// Keep JWT lifetime generous; idle timeout is enforced client-side at 30 minutes of inactivity
const TOKEN_TTL_SECONDS = 24 * 60 * 60; // 24 hours
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'users.dat');
const HANDS_FILE = path.join(DATA_DIR, 'hands.dat');
const PLAYS_FILE = path.join(DATA_DIR, 'plays.dat');

app.use(cors());
app.use(express.json());
app.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
});
app.use(express.static(path.join(__dirname, '..')));

function ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    [DATA_FILE, HANDS_FILE, PLAYS_FILE].forEach((file) => {
        if (!fs.existsSync(file)) {
            fs.writeFileSync(file, Buffer.alloc(0));
        }
    });
}

function encryptPassword(password) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
    const encrypted = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
        iv: iv.toString('base64'),
        tag: tag.toString('base64'),
        data: encrypted.toString('base64')
    };
}

function decryptPassword(enc) {
    if (!enc || !enc.iv || !enc.tag || !enc.data) return null;
    try {
        const iv = Buffer.from(enc.iv, 'base64');
        const tag = Buffer.from(enc.tag, 'base64');
        const encrypted = Buffer.from(enc.data, 'base64');
        const decipher = crypto.createDecipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
        decipher.setAuthTag(tag);
        const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
        return decrypted.toString('utf8');
    } catch (err) {
        return null;
    }
}

// Generic object encryption helpers
function encryptObject(obj) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
    const serialized = JSON.stringify(obj);
    const encrypted = Buffer.concat([cipher.update(serialized, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
        iv: iv.toString('base64'),
        tag: tag.toString('base64'),
        data: encrypted.toString('base64')
    };
}

function decryptObject(blob) {
    if (!blob || !blob.iv || !blob.tag || !blob.data) return null;
    try {
        const iv = Buffer.from(blob.iv, 'base64');
        const tag = Buffer.from(blob.tag, 'base64');
        const encrypted = Buffer.from(blob.data, 'base64');
        const decipher = crypto.createDecipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
        decipher.setAuthTag(tag);
        const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
        return JSON.parse(decrypted.toString('utf8'));
    } catch (err) {
        return null;
    }
}

function loadUsers() {
    ensureDataDir();
    const raw = fs.readFileSync(DATA_FILE);
    if (!raw || raw.length === 0) return [];
    const text = raw.toString('utf8');
    const lines = text.split('\n').filter(Boolean);
    const users = [];
    for (const line of lines) {
        try {
            const obj = JSON.parse(line);
            if (obj && obj.username && obj.password) users.push(obj);
        } catch (err) {
            // skip bad lines
        }
    }
    return users;
}

function saveUsers(users) {
    ensureDataDir();
    const payload = users.map((u) => JSON.stringify(u)).join('\n');
    const buffer = Buffer.from(payload, 'utf8');
    fs.writeFileSync(DATA_FILE, buffer);
}

function loadEncryptedList(filePath) {
    ensureDataDir();
    const raw = fs.readFileSync(filePath);
    if (!raw || raw.length === 0) return [];
    return raw
        .toString('utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => {
            try {
                const parsed = JSON.parse(line);
                return decryptObject(parsed);
            } catch (err) {
                return null;
            }
        })
        .filter(Boolean);
}

function saveEncryptedList(filePath, items) {
    ensureDataDir();
    const payload = items.map((item) => JSON.stringify(encryptObject(item))).join('\n');
    fs.writeFileSync(filePath, Buffer.from(payload, 'utf8'));
}

function toISODate(input) {
    if (!input) return null;
    const date = new Date(input);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString().slice(0, 10);
}

function vulnerabilityForDate(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return 'none';
    // Local weekday: 0=Sunday ... 6=Saturday
    const day = d.getDay();
    // Sunday none, Monday NS, Tuesday EW, Wednesday both, Thursday none, Fri/Sat default none
    const schedule = ['none', 'ns', 'ew', 'both', 'none', 'none', 'none'];
    return schedule[day] || 'none';
}

function toLocalISO(dateObj) {
    const yr = dateObj.getFullYear();
    const mo = `${dateObj.getMonth() + 1}`.padStart(2, '0');
    const dy = `${dateObj.getDate()}`.padStart(2, '0');
    return `${yr}-${mo}-${dy}`;
}

function getWeekWindow(referenceDate = new Date()) {
    const ref = new Date(referenceDate);
    const day = ref.getDay(); // local weekday, 0 = Sunday
    const sunday = new Date(ref);
    sunday.setDate(ref.getDate() - day);
    sunday.setHours(0, 0, 0, 0);
    const dates = [];
    for (let i = 0; i < 5; i++) {
        const d = new Date(sunday);
        d.setDate(sunday.getDate() + i);
        dates.push(toLocalISO(d));
    }
    return dates;
}

function getWeekWindowFromParam(startParam) {
    if (!startParam) return getWeekWindow();
    const start = toISODate(startParam);
    if (!start) return getWeekWindow();
    // Use the provided date as the reference; the helper will roll back to that week's Sunday
    return getWeekWindow(new Date(start + 'T00:00:00'));
}

function normalize(username) {
    return (username || '').trim().toLowerCase();
}

function ensureDefaultUsers() {
    const users = loadUsers();
    const existing = new Map(users.map((u) => [normalize(u.username), u]));
    let updated = false;

    const ensureUser = (username, nickname, role, password) => {
        const key = normalize(username);
        if (existing.has(key)) return;
        const user = {
            username,
            nickname,
            role,
            password: encryptPassword(password)
        };
        users.push(user);
        existing.set(key, user);
        updated = true;
    };

    ensureUser('admin', 'admin', 'admin', 'admin50!');
    ensureUser('rajnesh', 'raj', 'player', 'raj50!');

    if (updated) saveUsers(users);
}

function loadHands() {
    return loadEncryptedList(HANDS_FILE);
}

function saveHands(hands) {
    saveEncryptedList(HANDS_FILE, hands);
}

function loadPlays() {
    return loadEncryptedList(PLAYS_FILE);
}

function savePlays(plays) {
    saveEncryptedList(PLAYS_FILE, plays);
}

function upsertHand(entry) {
    const normalizedDate = toISODate(entry.date);
    if (!normalizedDate) return null;
    const all = loadHands();
    const filtered = all.filter((h) => h.date !== normalizedDate);
    const next = {
        date: normalizedDate,
        dealer: entry.dealer || 'S',
        vulnerability: entry.vulnerability || vulnerabilityForDate(normalizedDate),
        hands: entry.hands,
        createdBy: entry.createdBy,
        createdAt: new Date().toISOString()
    };
    filtered.push(next);
    saveHands(filtered);
    return next;
}

function getHandByDate(dateStr) {
    const target = toISODate(dateStr);
    if (!target) return null;
    const all = loadHands();
    return all.find((h) => h.date === target) || null;
}

function getPlayByUserDate(username, dateStr) {
    const target = toISODate(dateStr);
    if (!target) return null;
    const plays = loadPlays();
    return plays.find((p) => normalize(p.username) === normalize(username) && p.date === target) || null;
}

function recordPlay(entry) {
    const date = toISODate(entry.date);
    const plays = loadPlays();
    const exists = plays.find((p) => normalize(p.username) === normalize(entry.username) && p.date === date);
    if (exists) return null;
    const record = {
        username: entry.username,
        date,
        auction: entry.auction || [],
        notes: entry.notes || null,
        score: typeof entry.score === 'number' ? entry.score : null,
        submittedAt: new Date().toISOString()
    };
    plays.push(record);
    savePlays(plays);
    return record;
}

function issueToken(user) {
    return jwt.sign(
        {
            username: user.username,
            role: user.role,
            nickname: user.nickname
        },
        JWT_SECRET,
        { expiresIn: TOKEN_TTL_SECONDS }
    );
}

function authenticate(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Missing token' });
    jwt.verify(token, JWT_SECRET, (err, decoded) => {
        if (err) return res.status(401).json({ message: 'Invalid token' });
        req.user = decoded;
        next();
    });
}

function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
        return res.status(403).json({ message: 'Admin access required' });
    }
    next();
}

app.post('/api/login', (req, res) => {
    const { username, password } = req.body || {};
    if (!username || !password) return res.status(400).json({ message: 'Username and password required' });

    const users = loadUsers();
    const user = users.find((u) => normalize(u.username) === normalize(username));
    if (!user) return res.status(401).json({ message: 'Invalid credentials' });

    const stored = decryptPassword(user.password);
    if (!stored || stored !== password) return res.status(401).json({ message: 'Invalid credentials' });

    const token = issueToken(user);
    res.json({
        token,
        user: { username: user.username, nickname: user.nickname, role: user.role },
        expiresIn: TOKEN_TTL_SECONDS
    });
});

app.get('/api/session', authenticate, (req, res) => {
    res.json({ user: req.user });
});

app.get('/api/users', authenticate, requireAdmin, (req, res) => {
    const users = loadUsers().map((u) => ({ username: u.username, nickname: u.nickname, role: u.role }));
    res.json({ users });
});

app.post('/api/users', authenticate, requireAdmin, (req, res) => {
    const { username, password, nickname, role } = req.body || {};
    if (!username || !password || !nickname || !role) {
        return res.status(400).json({ message: 'username, password, nickname, and role are required' });
    }
    if (!['admin', 'player'].includes(role)) {
        return res.status(400).json({ message: 'role must be admin or player' });
    }

    const users = loadUsers();
    const exists = users.some((u) => normalize(u.username) === normalize(username));
    if (exists) return res.status(409).json({ message: 'User already exists' });

    users.push({
        username,
        nickname,
        role,
        password: encryptPassword(password)
    });
    saveUsers(users);
    res.status(201).json({ message: 'User created' });
});

app.delete('/api/users/:username', authenticate, requireAdmin, (req, res) => {
    const target = req.params.username;
    if (!target) return res.status(400).json({ message: 'username is required' });
    const normalized = normalize(target);
    if (normalized === 'admin') return res.status(400).json({ message: 'Cannot remove default admin' });

    const users = loadUsers();
    const remaining = users.filter((u) => normalize(u.username) !== normalized);
    if (remaining.length === users.length) return res.status(404).json({ message: 'User not found' });

    saveUsers(remaining);
    res.json({ message: 'User removed' });
});

// Admin: set a daily hand (dealer + all four seats)
app.post('/api/hands', authenticate, requireAdmin, (req, res) => {
    const { date, dealer, hands } = req.body || {};
    const normalizedDate = toISODate(date);
    if (!normalizedDate) return res.status(400).json({ message: 'Valid date is required (YYYY-MM-DD)' });
    const dealerUpper = (dealer || 'S').toUpperCase();
    if (!['N', 'E', 'S', 'W'].includes(dealerUpper)) {
        return res.status(400).json({ message: 'Dealer must be N, E, S, or W' });
    }
    if (!hands || !hands.N || !hands.E || !hands.S || !hands.W) {
        return res.status(400).json({ message: 'Hands for N, E, S, and W are required' });
    }

    const saved = upsertHand({
        date: normalizedDate,
        dealer: dealerUpper,
        vulnerability: vulnerabilityForDate(normalizedDate),
        hands,
        createdBy: req.user.username
    });

    if (!saved) return res.status(500).json({ message: 'Unable to save hand' });
    res.status(201).json({ message: 'Hand saved', hand: saved });
});

function buildWeekResponse(user, referenceDate) {
    const dates = getWeekWindow(referenceDate);
    const hands = loadHands();
    const plays = user ? loadPlays() : [];
    const today = toISODate(new Date());

    return dates.map((date) => {
        const hand = hands.find((h) => h.date === date) || null;
        const play = user ? plays.find((p) => normalize(p.username) === normalize(user.username) && p.date === date) : null;
        const isToday = date === today;
        const payload = {
            date,
            dealer: hand?.dealer || null,
            vulnerability: hand?.vulnerability || vulnerabilityForDate(date),
            hasHand: !!hand,
            playSubmitted: !!play,
            play: play ? { submittedAt: play.submittedAt, auction: play.auction || [] } : null
        };

        if (hand) {
            if (user && user.role !== 'admin' && isToday) {
                payload.hands = { S: hand.hands.S };
            } else if (user && user.role !== 'admin' && date > today) {
                payload.hands = null; // future days hidden until date
            } else {
                payload.hands = hand.hands;
            }
        } else {
            payload.hands = null;
        }
        return payload;
    });
}

// Player/admin: get today hand and status
app.get('/api/hands/today', authenticate, (req, res) => {
    const today = toISODate(new Date());
    const hand = getHandByDate(today);
    if (!hand) return res.status(404).json({ message: 'No hand set for today' });
    const play = getPlayByUserDate(req.user.username, today);
    const seats = ['N', 'E', 'S', 'W'];
    const missing = seats.filter((s) => !hand.hands || !hand.hands[s]);
    if (missing.length) {
        console.warn('[hands/today] Stored hand incomplete', { missing, hand: hand.hands, user: req.user.username });
        return res.status(500).json({ message: `Stored hand is incomplete; missing seats: ${missing.join(', ')}` });
    }
    // Always return full hands so the client engine can operate (UI can choose to hide)
    const fullHands = hand.hands;
    const payload = {
        date: today,
        dealer: hand.dealer,
        vulnerability: hand.vulnerability,
        hands: fullHands,
        play: play ? { submittedAt: play.submittedAt, auction: play.auction || [] } : null
    };
    res.json(payload);
});

// Player/admin: get week overview (defaults to current week)
app.get('/api/hands/week', authenticate, (req, res) => {
    const dates = getWeekWindowFromParam(req.query.start);
    const week = buildWeekResponse(req.user, dates[0]);
    res.json({ week });
});

// Admin: fetch exact day hand (full details)
app.get('/api/hands/day', authenticate, requireAdmin, (req, res) => {
    const { date } = req.query || {};
    const normalized = toISODate(date);
    if (!normalized) return res.status(400).json({ message: 'Valid date is required (YYYY-MM-DD)' });
    const hand = getHandByDate(normalized);
    if (!hand) return res.status(404).json({ message: 'No hand set for that date' });
    res.json({
        date: normalized,
        dealer: hand.dealer,
        vulnerability: hand.vulnerability,
        hands: hand.hands
    });
});

// Player: submit play/auction once per day
app.post('/api/hands/play', authenticate, (req, res) => {
    if (req.user.role !== 'player') {
        return res.status(403).json({ message: 'Only players submit results' });
    }
    const { date, auction, notes, score } = req.body || {};
    const normalizedDate = toISODate(date || new Date());
    const today = toISODate(new Date());
    if (normalizedDate !== today) {
        return res.status(400).json({ message: 'You can only submit for today' });
    }
    const hand = getHandByDate(normalizedDate);
    if (!hand) return res.status(404).json({ message: 'No hand configured for today' });
    const existing = getPlayByUserDate(req.user.username, normalizedDate);
    if (existing) return res.status(409).json({ message: 'You already submitted today' });

    const recorded = recordPlay({
        username: req.user.username,
        date: normalizedDate,
        auction: auction || [],
        notes: notes || null,
        score: typeof score === 'number' ? score : null
    });
    if (!recorded) return res.status(500).json({ message: 'Unable to record play' });
    res.status(201).json({ message: 'Play submitted', play: recorded });
});

// Weekly results for all players (with optional week start)
app.get('/api/hands/results/week', authenticate, (req, res) => {
    const weekDates = getWeekWindowFromParam(req.query.start);
    const plays = loadPlays();
    const users = loadUsers().filter((u) => u.role === 'player');

    const rows = users.map((u) => {
        const scores = {};
        weekDates.forEach((d) => {
            const play = plays.find((p) => normalize(p.username) === normalize(u.username) && p.date === d);
            scores[d] = play ? (typeof play.score === 'number' ? play.score : null) : null;
        });
        return {
            username: u.username,
            nickname: u.nickname,
            scores
        };
    });

    res.json({ dates: weekDates, results: rows });
});

ensureDefaultUsers();

app.listen(PORT, () => {
    console.log(`Bridge auth server listening on http://localhost:${PORT}`);
});
