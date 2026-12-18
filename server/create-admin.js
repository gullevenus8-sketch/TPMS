
const bcrypt = require('bcryptjs');
const db = require('./db');
const readline = require('readline/promises');

async function createAdmin() {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });

    try {
        console.log('\n=== CREATE FIRST TPMS ADMIN ===\n');

        const fullName = await rl.question('Full name: ');
        const username = await rl.question('Username: ');
        const email = await rl.question('Email: ');
        const password = await rl.question('Password: ');

        if (!fullName || !username || !email || !password) {
            throw new Error('All fields are required.');
        }

        if (password.length < 12) {
            throw new Error('Use a password with at least 12 characters.');
        }

        // Check if an admin already exists
        const [admins] = await db.query(
            "SELECT user_id FROM users WHERE role = 'admin' LIMIT 1"
        );

        if (admins.length > 0) {
            throw new Error('An administrator account already exists.');
        }

        // Securely hash the password
        const passwordHash = await bcrypt.hash(password, 12);

        // Save the administrator in MySQL
        await db.query(
            `INSERT INTO users
            (full_name, username, email, password_hash, role)
            VALUES (?, ?, ?, ?, 'admin')`,
            [fullName, username, email, passwordHash]
        );

        console.log('\nAdministrator account created successfully!');

    } catch (error) {
        console.error('\nError:', error.message);
    } finally {
        rl.close();
        await db.end();
    }
}

createAdmin();
