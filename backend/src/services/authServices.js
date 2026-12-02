import pool from "../config/database.js"
import bcrypt from "bcryptjs";
import jwt from 'jsonwebtoken';
import { error } from "node:console";
import { randomBytes } from 'node:crypto';

//ham tao ma benh nhan ngau nhien
const genPatientCode = () => {
    return `BN${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString('hex').toUpperCase()}`;
};

//
export const register = async (data) => {
    const {
        username,
        email,
        phone,
        password,
        full_name,
        date_of_birth,
        gender,
        address
    } = data;
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [roles] = await connection.execute(
            `SELECT id FROM roles WHERE code = ?`,
            ['patient']
        );

        if (roles.length === 0) {
            throw new Error('Không tìm thấy vai trò patient');
        }
        const roleId = roles[0].id;
        const passwordHash = await bcrypt.hash(password, 10);

        //tao user
        const [userResult] = await connection.execute(
            `INSERT INTO users
            (role_id, username, email, phone, password_hash, full_name)
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                roleId,
                username.trim(),
                email || null,
                phone || null,
                passwordHash,
                full_name.trim()
            ]

        );

        const userId = userResult.insertId;
        const patientCode = genPatientCode();

        //tao patient
        await connection.execute(
            `INSERT INTO patients
            (patient_code, user_id, full_name,
             date_of_birth, gender, phone, address)
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
                patientCode,
                userId,
                full_name.trim(),
                date_of_birth,
                gender,
                phone || null,
                address || null
            ]
        );
        await connection.commit();
        return {
            userId,
            username, 
            full_name,
            patientCode
        }



    } catch (error) {
        await connection.rollback();

        if (error.code === 'ER_DUP_ENTRY') {
            error.statusCode = 409;
            error.message = 'Username hoặc email đã tồn tại';
        }

        throw error;

    }
    finally {
        connection.release();
    }


}
    //ham dang nhap
export const login = async (data, metadata) => {
    const connection = await pool.getConnection();
    const {identifier, password} = data;
    try{
        await connection.beginTransaction();
        const [users] = await connection.execute(
            `SELECT
                u.id,
                u.username,
                u.password_hash,
                u.full_name,
                u.is_active,
                u.failed_logins,
                u.locked_until,
                u.deleted_at,
                r.code AS role
             FROM users u
             JOIN roles r ON u.role_id = r.id
             WHERE u.username = ? OR u.email = ?
             LIMIT 1`,
            [identifier, identifier]
        );
        const user = users[0];
        //user k ton tai
        if (!user) {
             
            await connection.execute(
                `INSERT INTO login_logs
                (user_id, username_attempted, status, ip_address, user_agent)
                VALUES (NULL, ?, 'failed', ?, ?)`,
                [identifier, metadata.ip, metadata.userAgent]
            );

            await connection.commit();

            throw Object.assign(
                new Error('Sai tài khoản hoặc mật khẩu'),
                { statusCode: 401 }
            );
        }
        //ham ghi nhat ki
        const writeLoginLog =  async (status) => {
            await connection.execute(
                `INSERT INTO login_logs
                (user_id, username_attempted, status, ip_address, user_agent)
                VALUES (?, ?, ?, ?, ?)`,
                [
                    user.id,
                    identifier,
                    status,
                    metadata.ip,
                    metadata.userAgent
                ]
            );
        };
        //kiem tra user bi xoa hoac bi khoa
        if (user.deleted_at || !user.is_active) {
            await writeLoginLog('failed');
            await connection.commit();
            throw Object.assign(
                new Error('Tài khoản không tồn tại hoặc đã bị vô hiệu hóa'),
                { statusCode: 403 }
            );
        }
        //kiem tra user bi khoa tam thoi
        if (user.locked_until && new Date(user.locked_until) > new Date()) {
            await writeLoginLog('failed');
            await connection.commit();
            throw Object.assign(
                new Error('Tài khoản bị khóa tạm thời. Vui lòng thử lại sau.'),
                { statusCode: 403 }
            );
        }
        const passwordMatch = await bcrypt.compare(password, user.password_hash); // backend lấy salt từ db và mã hóa password nhập vào để so sánh với password_hash trong db
        // dang nhap that bai
        if (!passwordMatch) {
            //tang so lan dang nhap that bai
            const failedLogins = user.failed_logins + 1;
            const shouldLock = failedLogins >= 5;
            await connection.execute(
                `UPDATE users
                 SET failed_logins = ?,
                     locked_until = ?
                 WHERE id = ?`,
                [
                    failedLogins,
                    shouldLock
                        ? new Date(Date.now() + 5 * 60 * 1000)
                        : null,
                    user.id
                ]
            );
            await writeLoginLog(shouldLock ? 'locked' : 'failed');
            await connection.commit();
            throw Object.assign(
                new Error(
                    shouldLock? 'Tài khoản đã bị khóa 5 phút do nhập sai mật khẩu quá nhiều lần' : 'Sai tài khoản hoặc mật khẩu'),
                { statusCode: 401 }
            );
            
        }
        //dang nhap thanh cong
        await connection.execute(
            `UPDATE users
             SET failed_logins = 0,
                 locked_until = NULL,
                 last_login_at = NOW()
             WHERE id = ?`,
            [user.id]
        );
        
        await writeLoginLog('success');
        const tokenPayload = jwt.sign( {
            sub : String(user.id),
            role : user.role,
        }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '1h' });
        await connection.commit();
        return {  token: tokenPayload, user : {
            id: user.id,
            username: user.username,
            full_name: user.full_name,
            role: user.role
        } };

    }
    catch (error) {
        await connection.rollback();
        throw error;
    }
    finally {
        connection.release();
    }
};
export const getUserById = async (userId) => {
    const [users] = await pool.execute(
        `SELECT id, username, role_id
         FROM users
         WHERE id = ?`,
        [userId]
    );
    return users[0];
}

export const logout = async (userId) => {
    const connection = await pool.getConnection();
    try {

    }

    catch (error) {}
}

export const changePassword = async (userId, oldPassword, newPassword) => {
    const [users] = await pool.execute(
        `SELECT password_hash
         FROM users
         WHERE id = ?`,
        [userId]
    );
    if (users.length === 0) {
        throw Object.assign(
            new Error('Không tìm thấy tài khoản'),
            { statusCode: 404 }
        );
    }
    const user = users[0];
    const passwordMatch = await bcrypt.compare(oldPassword, user.password_hash);
    if (!passwordMatch) {
        throw Object.assign(
            new Error('Mật khẩu cũ không đúng'),
            { statusCode: 400 }
        );
    }
    const newPasswordHash = await bcrypt.hash(newPassword, 10);
    await pool.execute(
        `UPDATE users
         SET password_hash = ?
         WHERE id = ?`,
        [newPasswordHash, userId]
    );
    return { message: 'Đổi mật khẩu thành công'
    };
}