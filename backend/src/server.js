
import dotenv from 'dotenv';
import app from './app.js';
import pool from './config/database.js';

dotenv.config();

const PORT = process.env.PORT || 3000;

async function startServer() {
    try {
        // Kiểm tra kết nối MySQL
        const connection = await pool.getConnection();

        console.log('MySQL connected successfully!');

        connection.release();

        // Khởi động server
        app.listen(PORT, () => {
            console.log(`Server running at http://localhost:${PORT}`);
        });

    } catch (error) {
        console.error('Cannot connect to MySQL:', error.message);
        process.exit(1);
    }
}

startServer();
