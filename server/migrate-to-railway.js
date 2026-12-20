
const mysql = require('mysql2/promise');
require('dotenv').config({ path: '.env.railway' });

const localConfig = {
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'tpms_db',
    port: 3306
};

const railwayConfig = {
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT) || 3306,
    ssl: { rejectUnauthorized: false }
};

async function main() {
    let local;
    let online;
    let transactionStarted = false;

    try {
        if (
            !railwayConfig.host ||
            !railwayConfig.user ||
            !railwayConfig.password ||
            !railwayConfig.database
        ) {
            throw new Error('Railway credentials missing from .env.railway');
        }

        local = await mysql.createConnection(localConfig);
        online = await mysql.createConnection(railwayConfig);

        console.log('Connected to local MySQL and Railway.');

        const tables = [
            'species',
            'sites',
            'species_sites',
            'batches',
            'plantings_db',
            'monitoring'
        ];

        // Make sure local tables exist.
        const [localTables] = await local.query('SHOW TABLES');
        const localNames = localTables.map(row => Object.values(row)[0]);

        for (const table of ['users', ...tables]) {
            if (!localNames.includes(table)) {
                throw new Error(`Local table ${table} does not exist.`);
            }
        }

        // Create destination tables if missing.
        const definitions = [
            `CREATE TABLE IF NOT EXISTS species (
                species_id VARCHAR(30) NOT NULL,
                common_name VARCHAR(150) NOT NULL,
                scientific_name VARCHAR(150) NOT NULL,
                category VARCHAR(100) DEFAULT NULL,
                growth_rate VARCHAR(50) DEFAULT NULL,
                maturity_years INT DEFAULT NULL,
                description TEXT DEFAULT NULL,
                PRIMARY KEY (species_id),
                UNIQUE KEY scientific_name (scientific_name)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

            `CREATE TABLE IF NOT EXISTS sites (
                site_id VARCHAR(30) NOT NULL,
                site_name VARCHAR(150) NOT NULL,
                municipality VARCHAR(150) DEFAULT NULL,
                site_type VARCHAR(100) DEFAULT NULL,
                area_hectares DECIMAL(10,2) NOT NULL,
                latitude DECIMAL(10,7) DEFAULT NULL,
                longitude DECIMAL(10,7) DEFAULT NULL,
                status VARCHAR(50) NOT NULL,
                coordinator_id INT DEFAULT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (site_id),
                KEY coordinator_id (coordinator_id),
                CONSTRAINT sites_ibfk_1 FOREIGN KEY (coordinator_id)
                    REFERENCES users(user_id) ON DELETE SET NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

            `CREATE TABLE IF NOT EXISTS species_sites (
                species_id VARCHAR(30) NOT NULL,
                site_id VARCHAR(30) NOT NULL,
                PRIMARY KEY (species_id, site_id),
                KEY site_id (site_id),
                CONSTRAINT species_sites_ibfk_1 FOREIGN KEY (species_id)
                    REFERENCES species(species_id) ON DELETE CASCADE,
                CONSTRAINT species_sites_ibfk_2 FOREIGN KEY (site_id)
                    REFERENCES sites(site_id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

            `CREATE TABLE IF NOT EXISTS batches (
                batch_id VARCHAR(30) NOT NULL,
                species_id VARCHAR(30) NOT NULL,
                source_nursery VARCHAR(150) NOT NULL,
                date_received DATE DEFAULT NULL,
                quantity_total INT NOT NULL,
                quantity_available INT NOT NULL,
                received_by INT DEFAULT NULL,
                PRIMARY KEY (batch_id),
                KEY received_by (received_by),
                KEY fk_batches_species (species_id),
                CONSTRAINT batches_ibfk_2 FOREIGN KEY (received_by)
                    REFERENCES users(user_id) ON DELETE SET NULL,
                CONSTRAINT fk_batches_species FOREIGN KEY (species_id)
                    REFERENCES species(species_id)
                    ON DELETE CASCADE ON UPDATE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

            `CREATE TABLE IF NOT EXISTS plantings_db (
                ID INT NOT NULL AUTO_INCREMENT,
                batch_id VARCHAR(30) DEFAULT NULL,
                site_id VARCHAR(30) DEFAULT NULL,
                Date DATE NOT NULL,
                Species VARCHAR(150) NOT NULL,
                Site VARCHAR(150) NOT NULL,
                Planted INT NOT NULL DEFAULT 0,
                Alive INT NOT NULL DEFAULT 0,
                plantedBy VARCHAR(150) NOT NULL,
                planted_by_user_id INT DEFAULT NULL,
                notes VARCHAR(255) DEFAULT NULL,
                species_id VARCHAR(30) DEFAULT NULL,
                order_source VARCHAR(150) DEFAULT NULL,
                batch_status VARCHAR(40) NOT NULL DEFAULT 'Planted',
                order_managed TINYINT(1) NOT NULL DEFAULT 0,
                PRIMARY KEY (ID),
                KEY idx_plantings_batch_id (batch_id),
                KEY idx_plantings_site_id (site_id),
                KEY idx_plantings_species_id (species_id),
                CONSTRAINT fk_plantingsdb_batch FOREIGN KEY (batch_id)
                    REFERENCES batches(batch_id)
                    ON DELETE CASCADE ON UPDATE CASCADE,
                CONSTRAINT fk_plantingsdb_site FOREIGN KEY (site_id)
                    REFERENCES sites(site_id)
                    ON DELETE CASCADE ON UPDATE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,

            `CREATE TABLE IF NOT EXISTS monitoring (
                monitoring_id VARCHAR(30) NOT NULL,
                planting_id INT NOT NULL,
                monitored_by INT DEFAULT NULL,
                monitor_date DATE NOT NULL,
                trees_alive INT NOT NULL,
                avg_height_cm DECIMAL(10,2) DEFAULT NULL,
                health_status VARCHAR(50) DEFAULT NULL,
                remarks TEXT DEFAULT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (monitoring_id),
                KEY monitored_by (monitored_by),
                KEY fk_monitoring_planting (planting_id),
                CONSTRAINT fk_monitoring_planting FOREIGN KEY (planting_id)
                    REFERENCES plantings_db(ID)
                    ON DELETE CASCADE ON UPDATE CASCADE,
                CONSTRAINT monitoring_ibfk_2 FOREIGN KEY (monitored_by)
                    REFERENCES users(user_id) ON DELETE SET NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
        ];

        for (const sql of definitions) {
            await online.query(sql);
        }

        // Never overwrite existing destination records.
        for (const table of tables) {
            const [[count]] = await online.query(
                `SELECT COUNT(*) AS total FROM \`${table}\``
            );

            if (Number(count.total) !== 0) {
                throw new Error(
                    `Railway table ${table} already has records. Stopping safely.`
                );
            }
        }

        await online.beginTransaction();
        transactionStarted = true;

        // Map local user IDs to safe Railway user IDs.
        const [users] = await local.query(
            'SELECT * FROM users ORDER BY user_id'
        );

        const userMap = new Map();

        for (const user of users) {
            const [existing] = await online.execute(
                'SELECT user_id, username, email FROM users WHERE username = ? OR email = ?',
                [user.username, user.email]
            );

            let newId;

            if (existing.length) {
                if (
                    existing.length !== 1 ||
                    existing[0].username !== user.username ||
                    existing[0].email !== user.email
                ) {
                    throw new Error(
                        `Username/email conflict: ${user.username}`
                    );
                }

                newId = existing[0].user_id;
            } else {
                const [result] = await online.execute(
                    `INSERT INTO users
                    (full_name, username, email, password_hash, role, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)`,
                    [
                        user.full_name,
                        user.username,
                        user.email,
                        user.password_hash,
                        user.role,
                        user.created_at
                    ]
                );

                newId = result.insertId;
            }

            userMap.set(Number(user.user_id), Number(newId));

            console.log(
                `${user.username}: local ID ${user.user_id} -> online ID ${newId}`
            );
        }

        const [species] = await local.query('SELECT * FROM species');
        const [sites] = await local.query('SELECT * FROM sites');
        const [speciesSites] = await local.query('SELECT * FROM species_sites');
        const [batches] = await local.query('SELECT * FROM batches');
        const [plantings] = await local.query('SELECT * FROM plantings_db');
        const [monitoring] = await local.query('SELECT * FROM monitoring');

        async function copy(table, columns, rows) {
            for (const row of rows) {
                const fields = columns.map(c => `\`${c}\``).join(', ');
                const marks = columns.map(() => '?').join(', ');

                await online.execute(
                    `INSERT INTO \`${table}\` (${fields}) VALUES (${marks})`,
                    columns.map(c => row[c] ?? null)
                );
            }

            console.log(`${table}: imported ${rows.length} records`);
        }

        await copy('species', [
            'species_id', 'common_name', 'scientific_name',
            'category', 'growth_rate', 'maturity_years', 'description'
        ], species);

        await copy('sites', [
            'site_id', 'site_name', 'municipality', 'site_type',
            'area_hectares', 'latitude', 'longitude', 'status',
            'coordinator_id', 'created_at'
        ], sites.map(row => ({
            ...row,
            coordinator_id: row.coordinator_id == null
                ? null : userMap.get(Number(row.coordinator_id))
        })));

        await copy('species_sites', [
            'species_id', 'site_id'
        ], speciesSites);

        await copy('batches', [
            'batch_id', 'species_id', 'source_nursery',
            'date_received', 'quantity_total',
            'quantity_available', 'received_by'
        ], batches.map(row => ({
            ...row,
            received_by: row.received_by == null
                ? null : userMap.get(Number(row.received_by))
        })));

        await copy('plantings_db', [
            'ID', 'batch_id', 'site_id', 'Date', 'Species',
            'Site', 'Planted', 'Alive', 'plantedBy',
            'planted_by_user_id', 'notes'
        ], plantings.map(row => ({
            ...row,
            planted_by_user_id: row.planted_by_user_id == null
                ? null : userMap.get(Number(row.planted_by_user_id))
        })));
        await online.query(
            `UPDATE plantings_db p
             INNER JOIN batches b ON b.batch_id = p.batch_id
             SET p.species_id = b.species_id
             WHERE p.species_id IS NULL`
        );

        await copy('monitoring', [
            'monitoring_id', 'planting_id', 'monitored_by',
            'monitor_date', 'trees_alive', 'avg_height_cm',
            'health_status', 'remarks', 'created_at'
        ], monitoring.map(row => ({
            ...row,
            monitored_by: row.monitored_by == null
                ? null : userMap.get(Number(row.monitored_by))
        })));

        await online.commit();
        transactionStarted = false;

        console.log('\n=== MIGRATION SUCCESSFUL ===');

        for (const table of ['users', ...tables]) {
            const [[result]] = await online.query(
                `SELECT COUNT(*) AS total FROM \`${table}\``
            );

            console.log(`${table}: ${result.total} records`);
        }

    } catch (error) {
        if (online && transactionStarted) {
            await online.rollback();
            console.log('Transaction rolled back.');
        }

        console.error('\nMIGRATION FAILED:', error.message);
        process.exitCode = 1;

    } finally {
        if (local) await local.end();
        if (online) await online.end();
    }
}

main();
