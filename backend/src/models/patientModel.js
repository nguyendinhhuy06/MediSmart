export const create = async (executor, {
    patientCode,
    userId,
    fullName,
    dateOfBirth,
    gender,
    phone,
    address
}) => {
    await executor.execute(
        `INSERT INTO patients
         (patient_code, user_id, full_name, date_of_birth, gender, phone, address)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [patientCode, userId, fullName, dateOfBirth, gender, phone, address]
    );
};
