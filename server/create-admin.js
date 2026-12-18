
require('dotenv').config({ path: '.env.railway' });

const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const readline = require('readline');

const db = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT),
    ssl: { rejectUnauthorized: false }
});

function askHidden(question) {
    return new Promise((resolve) => {
        const stdin = process.stdin;

        if (!stdin.isTTY) {
            throw new Error('Please run this script in CMD or PowerShell.');
        }

        readline.emitKeypressEvents(stdin);
        stdin.setRawMode(true);

        let password = '';

        process.stdout.write(question);

        stdin.on('keypress', function handler(char, key) {
            if (key && key.ctrl && key.name === 'c') {
                stdin.setRawMode(false);
                process.exit();
            }

            if (key && key.name === 'return') {
                stdin.setRawMode(false);
                stdin.pause();
                stdin.removeListener('keypress', handler);
                process.stdout.write('\n');
                resolve(password);
            } else if (key && key.name === 'backspace') {
                password = password.slice(0, -1);
                process.stdout.write('\b \b');
            } else if (char && !key.ctrl && !key.meta) {
                password += char;
                process.stdout.write('*');
            }
        });

        stdin.resume();
    });
}

async function createAdmin() {
    try {
        console.log('\n=== CREATE FIRST TPMS ADMIN ===\n');

        const fullName = 'John Cena';
        const username = 'john';
        const email = 'john@gmail.com';

        const password = await askHidden('Administrator password: ');

        if (password.length < 12) {
            throw new Error('Password must contain at least 12 characters.');
        }

        const [admins] = await db.query(
            "SELECT user_id FROM users WHERE role = 'admin' LIMIT 1"
        );

        if (admins.length > 0) {
            throw new Error('An administrator account already exists.');
        }

        const passwordHash = await bcrypt.hash(password, 12);

        await db.query(
            `INSERT INTO users
            (full_name, username, email, password_hash, role)
            VALUES (?, ?, ?, ?, 'admin')`,
            [fullName, username, email, passwordHash]
        );

        console.log('\nAdministrator created successfully!');
        console.log('Username: john');
        console.log('Email: john@gmail.com');

    } catch (error) {
        console.error('\nError:', error.message);
    } finally {
        await db.end();
    }
}

createAdmin();
