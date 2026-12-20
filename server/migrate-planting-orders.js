const db = require('./db');

async function ensureColumn(name, definition) {
    const [rows] = await db.query(
        `SELECT COUNT(*) AS column_count
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'plantings_db'
           AND COLUMN_NAME = ?`,
        [name]
    );

    if (Number(rows[0].column_count) === 0) {
        await db.query(`ALTER TABLE plantings_db ADD COLUMN ${name} ${definition}`);
        console.log(`Added plantings_db.${name}`);
    }
}

async function ensureIndex(name, column) {
    const [rows] = await db.query(
        `SELECT COUNT(*) AS index_count
         FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'plantings_db'
           AND INDEX_NAME = ?`,
        [name]
    );

    if (Number(rows[0].index_count) === 0) {
        await db.query(`ALTER TABLE plantings_db ADD INDEX ${name} (${column})`);
        console.log(`Added index ${name}`);
    }
}

async function main() {
    await ensureColumn('species_id', 'VARCHAR(30) DEFAULT NULL');
    await ensureColumn('order_source', 'VARCHAR(150) DEFAULT NULL');
    await ensureColumn('batch_status', "VARCHAR(40) NOT NULL DEFAULT 'Planted'");
    await ensureColumn('order_managed', 'TINYINT(1) NOT NULL DEFAULT 0');
    await ensureIndex('idx_plantings_species_id', 'species_id');

    await db.query(
        `UPDATE plantings_db p
         INNER JOIN batches b ON b.batch_id = p.batch_id
         SET p.species_id = b.species_id
         WHERE p.species_id IS NULL`
    );

    console.log('Planting order schema is ready.');
}

main()
    .catch(error => {
        console.error('Planting order migration failed:', error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await db.end();
    });
