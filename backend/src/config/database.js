
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: Number(process.env.DB_PORT),
    timezone: '+07:00',
    allowPublicKeyRetrieval: true,

    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Ép session time_zone = '+07:00' cho mọi kết nối trong pool để NOW(), CURDATE(), CURRENT_TIMESTAMP luôn theo giờ Việt Nam
pool.pool.on('connection', (connection) => {
    connection.query("SET time_zone = '+07:00'");
});

export default pool;
