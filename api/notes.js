import { createClient } from 'redis';

const KEY = 'notes';
const MAX_NOTES = 200;
const MAX_TEXT = 5000;

let clientPromise;
function getClient() {
    if (!clientPromise) {
        const client = createClient({ url: process.env.REDIS_URL });
        client.on('error', (err) => { console.error('Redis error:', err); });
        client.on('end', () => { clientPromise = null; });
        clientPromise = client.connect().catch((err) => {
            clientPromise = null;
            throw err;
        });
    }
    return clientPromise;
}

function sanitize(input) {
    if (!Array.isArray(input)) return [];
    const out = [];
    const seen = new Set();
    for (const n of input) {
        if (!n || typeof n !== 'object') continue;
        const id = typeof n.id === 'string' ? n.id.slice(0, 64) : null;
        if (!id || seen.has(id)) continue;
        const x = Number(n.x);
        const y = Number(n.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const text = typeof n.text === 'string' ? n.text.slice(0, MAX_TEXT) : '';
        seen.add(id);
        out.push({ id, x, y, text });
        if (out.length >= MAX_NOTES) break;
    }
    return out;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');

    try {
        const client = await getClient();

        if (req.method === 'GET') {
            const raw = await client.get(KEY);
            const notes = raw ? sanitize(JSON.parse(raw)) : [];
            return res.status(200).json({ notes });
        }

        if (req.method === 'PUT') {
            const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
            const notes = sanitize(body && body.notes);
            await client.set(KEY, JSON.stringify(notes));
            return res.status(200).json({ notes });
        }

        res.setHeader('Allow', 'GET, PUT');
        return res.status(405).json({ error: 'Method not allowed' });
    } catch (err) {
        console.error('Notes API error:', err);
        return res.status(500).json({ error: 'Server error' });
    }
}
