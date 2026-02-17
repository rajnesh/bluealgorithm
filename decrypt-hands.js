const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_FILE = path.join(__dirname, 'server', 'data', 'hands.dat');
const KEY_MATERIAL = 'userdata50!';

const key = crypto.createHash('sha256').update(KEY_MATERIAL).digest();

function decryptObject(blob) {
    const iv = Buffer.from(blob.iv, 'base64');
    const tag = Buffer.from(blob.tag, 'base64');
    const enc = Buffer.from(blob.data, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
    return JSON.parse(dec.toString('utf8'));
}

const raw = fs.readFileSync(DATA_FILE, 'utf8').trim().split(/\n+/).filter(Boolean);
console.log('entries', raw.length);
raw.forEach((line, idx) => {
    const blob = JSON.parse(line);
    const dec = decryptObject(blob);
    console.log('---', idx, JSON.stringify(dec));
});
