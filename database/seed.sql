-- =====================================================================
-- MediSmart - seed.sql : DỮ LIỆU GIẢ LẬP để demo/kiểm thử
-- Thứ tự chạy: schema.sql -> triggers.sql -> seed.sql (trên DB mới, trống)
-- Mật khẩu mọi tài khoản: 123456 (CHỈ dùng cho demo)
-- DATETIME lưu theo UTC (01:00 UTC = 08:00 giờ Việt Nam); ngày tính theo lúc nạp.
-- =====================================================================
USE medismart;
SET NAMES utf8mb4;
SET time_zone = '+00:00';
SET @d = DATE(UTC_TIMESTAMP() + INTERVAL 7 HOUR);   -- hôm nay (giờ VN)
SET @pw = '$2b$10$IXdCFQRsGqT8V2cGgK4bq.N13IHH9X1MotI/2z5GXM8xkCG/T01Ay';
START TRANSACTION;

-- 1. Tài khoản (role: 1 admin, 2 lễ tân, 3 bác sĩ, 4 dược sĩ, 5 bệnh nhân)
INSERT INTO users (id,role_id,username,email,phone,password_hash,full_name) VALUES
(1,1,'admin','admin@medismart.test','0900000001',@pw,'Nguyễn Quản Trị'),
(2,2,'letan01','letan01@medismart.test','0900000002',@pw,'Trần Thị Lan'),
(3,3,'bs.minh','minh@medismart.test','0900000003',@pw,'Lê Hoàng Minh'),
(4,3,'bs.hoa','hoa@medismart.test','0900000004',@pw,'Phạm Thu Hoa'),
(5,3,'bs.nam','nam@medismart.test','0900000005',@pw,'Vũ Đức Nam'),
(6,4,'duocsi01','duocsi01@medismart.test','0900000006',@pw,'Đỗ Mai Anh'),
(7,5,'benhnhan01','bn01@medismart.test','0900000101',@pw,'Nguyễn Văn An'),
(8,5,'benhnhan02','bn02@medismart.test','0900000102',@pw,'Trần Thị Bích');

-- 2. Bác sĩ, lịch làm việc (cả 7 ngày để demo ngày nào cũng được)
INSERT INTO specialties (id,name,description) VALUES
(1,'Nội tổng quát','Khám các bệnh nội khoa thường gặp'),
(2,'Nhi khoa','Khám trẻ em'),
(3,'Tai Mũi Họng','Khám tai, mũi, họng');

INSERT INTO doctors (id,user_id,specialty_id,license_no,title) VALUES
(1,3,1,'DEMO-001','BS.CKI'),(2,4,2,'DEMO-002','ThS.BS.'),(3,5,3,'DEMO-003','BS.');

INSERT INTO doctor_schedules (doctor_id,weekday,start_time,end_time)
SELECT doc.id, w.n, s.a, s.b
FROM doctors doc
CROSS JOIN (SELECT 1 n UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6 UNION SELECT 7) w
CROSS JOIN (SELECT '08:00:00' a,'11:30:00' b UNION SELECT '13:30:00','17:00:00') s;

INSERT INTO doctor_schedule_exceptions (doctor_id,exception_date,reason,created_by) VALUES
(3,@d + INTERVAL 3 DAY,'Nghỉ phép',1);

-- 3. Hoạt chất, bệnh nhân
INSERT INTO active_ingredients (id,name) VALUES
(1,'Paracetamol'),(2,'Amoxicillin'),(3,'Loratadine'),(4,'Omeprazole'),(5,'Natri clorid');
    Đã có	BE nhận { fullName, dateOfBirth, gender, phone, address, emergencyContactName, emergencyContactPhone, note, forceCreate } (chạy transaction, tự sinh patient_code, ghi access_logs + audit_logs). Bảng patients không có cột relationship trong liên hệ khẩn cấp và không có cột email riê
INSERT INTO patients (id,patient_code,user_id,full_name,date_of_birth,gender,phone,address,created_by) VALUES
(1,'BN000001',7,'Nguyễn Văn An','1990-03-12','male','0900000101','Cầu Giấy, Hà Nội',2),
(2,'BN000002',8,'Trần Thị Bích','1985-07-25','female','0900000102','Đống Đa, Hà Nội',2),
(3,'BN000003',NULL,'Lê Gia Bảo','2019-11-02','male','0900000103','Ba Đình, Hà Nội',2),
(4,'BN000004',NULL,'Phạm Văn Cường','1958-01-30','male','0900000104','Thanh Xuân, Hà Nội',2),
(5,'BN000005',NULL,'Hoàng Thu Dung','2001-09-18','female','0900000105','Hai Bà Trưng, Hà Nội',2);

INSERT INTO patient_allergies (patient_id,allergen,active_ingredient_id,reaction,severity,created_by) VALUES
(1,'Amoxicillin',2,'Nổi mề đay','moderate',2),
(3,'Hải sản',NULL,'Ngứa, phát ban','mild',2);
INSERT INTO patient_conditions (patient_id,condition_name,created_by) VALUES
(4,'Tăng huyết áp',3),(4,'Đái tháo đường típ 2',3);
INSERT INTO patient_relations (account_user_id,patient_id,relationship) VALUES (8,3,'con');

-- 4. Dịch vụ, thuốc, kho
INSERT INTO services (id,code,name,category,price) VALUES
(1,'KHAM-NOI','Khám nội tổng quát','consultation',150000),
(2,'KHAM-NHI','Khám nhi','consultation',180000),
(3,'KHAM-TMH','Khám tai mũi họng','consultation',170000),
(4,'XN-MAU','Tổng phân tích máu','lab',120000),
(5,'SA-BUNG','Siêu âm ổ bụng','lab',200000),
(6,'TT-RUAMUI','Hút rửa mũi','procedure',60000);

INSERT INTO suppliers (id,name,phone,address) VALUES
(1,'Công ty Dược Demo A','0900000201','Hà Nội'),(2,'Công ty Dược Demo B','0900000202','Bắc Ninh');

INSERT INTO medicines (id,code,name,strength,dosage_form,sale_price,min_stock,requires_prescription) VALUES
(1,'PARA500','Paracetamol 500','500mg','viên',1000,100,0),
(2,'AMOX500','Amoxicillin 500','500mg','viên',2000,100,1),
(3,'LORA10','Loratadine 10','10mg','viên',1500,50,0),
(4,'OMEP20','Omeprazole 20','20mg','viên',2500,50,1),
(5,'NACL09','Nước muối sinh lý 0,9%','500ml','chai',10000,20,0);

INSERT INTO medicine_units (id,medicine_id,unit_name,conversion_factor,is_base_unit) VALUES
(1,1,'viên',1,1),(2,1,'vỉ',10,0),(3,1,'hộp',100,0),
(4,2,'viên',1,1),(5,2,'vỉ',10,0),(6,3,'viên',1,1),(7,3,'vỉ',10,0),
(8,4,'viên',1,1),(9,4,'vỉ',10,0),(10,5,'chai',1,1);

INSERT INTO medicine_ingredients VALUES
(1,1,500,'mg'),(2,2,500,'mg'),(3,3,10,'mg'),(4,4,20,'mg'),(5,5,0.9,'%');

-- Lô tạo với tồn 0, tồn được cộng qua sổ kho (trigger)
INSERT INTO medicine_batches (id,medicine_id,supplier_id,batch_no,expiry_date,qty_received,import_price,created_by) VALUES
(1,1,1,'PARA-A',@d + INTERVAL 60 DAY,200,600,6),
(2,1,1,'PARA-B',@d + INTERVAL 500 DAY,500,650,6),
(3,2,1,'AMOX-A',@d + INTERVAL 365 DAY,300,1200,6),
(4,3,2,'LORA-A',@d + INTERVAL 400 DAY,200,900,6),
(5,4,2,'OMEP-A',@d + INTERVAL 300 DAY,30,1600,6),   -- dưới ngưỡng tồn thấp
(6,5,2,'NACL-A',@d + INTERVAL 20 DAY,50,6000,6);    -- sắp hết hạn
-- Không dùng INSERT ... SELECT từ medicine_batches: trigger sẽ báo lỗi 1442
INSERT INTO stock_transactions (batch_id,txn_type,qty_delta,created_by) VALUES
(1,'import',200,6),(2,'import',500,6),(3,'import',300,6),(4,'import',200,6),(5,'import',30,6),(6,'import',50,6);

-- 5. Lịch hẹn và hàng chờ (1-2: hôm qua, 3-5: hôm nay, 6-8: sắp tới)
INSERT INTO appointments (id,appointment_code,patient_id,doctor_id,start_time,end_time,status,source,reason,cancel_reason,created_by) VALUES
(1,'LH000001',1,1,TIMESTAMP(@d - INTERVAL 1 DAY,'01:00'),TIMESTAMP(@d - INTERVAL 1 DAY,'01:20'),'completed','online','Sốt, đau họng',NULL,7),
(2,'LH000002',2,3,TIMESTAMP(@d - INTERVAL 1 DAY,'02:00'),TIMESTAMP(@d - INTERVAL 1 DAY,'02:20'),'no_show','receptionist','Ngạt mũi',NULL,2),
(3,'LH000003',4,1,TIMESTAMP(@d,'01:00'),TIMESTAMP(@d,'01:20'),'checked_in','receptionist','Tái khám huyết áp',NULL,2),
(4,'LH000004',5,1,TIMESTAMP(@d,'01:20'),TIMESTAMP(@d,'01:40'),'confirmed','online','Đau dạ dày',NULL,NULL),
(5,'LH000005',3,2,TIMESTAMP(@d,'02:00'),TIMESTAMP(@d,'02:20'),'pending','online','Ho nhiều',NULL,8),
(6,'LH000006',1,3,TIMESTAMP(@d + INTERVAL 1 DAY,'07:00'),TIMESTAMP(@d + INTERVAL 1 DAY,'07:20'),'confirmed','online','Viêm họng',NULL,7),
(7,'LH000007',2,1,TIMESTAMP(@d + INTERVAL 2 DAY,'01:00'),TIMESTAMP(@d + INTERVAL 2 DAY,'01:20'),'cancelled','online','Mệt mỏi','Bận việc',8),
(8,'LH000008',2,1,TIMESTAMP(@d + INTERVAL 2 DAY,'02:00'),TIMESTAMP(@d + INTERVAL 2 DAY,'02:20'),'pending','online','Mệt mỏi',NULL,8);

INSERT INTO appointment_status_logs (appointment_id,changed_by,old_status,new_status,reason) VALUES
(1,7,NULL,'pending',NULL),(1,2,'pending','confirmed',NULL),(1,2,'confirmed','checked_in',NULL),
(1,3,'checked_in','in_progress',NULL),(1,3,'in_progress','completed',NULL),
(2,2,'confirmed','no_show','Không đến'),(3,2,'confirmed','checked_in',NULL),
(7,8,'pending','cancelled','Bận việc');

INSERT INTO queue_tickets (id,doctor_id,patient_id,appointment_id,queue_date,ticket_number,status,checked_in_at,called_at,finished_at,created_by) VALUES
(1,1,1,1,@d - INTERVAL 1 DAY,1,'done',TIMESTAMP(@d - INTERVAL 1 DAY,'00:50'),TIMESTAMP(@d - INTERVAL 1 DAY,'01:00'),TIMESTAMP(@d - INTERVAL 1 DAY,'01:18'),2),
(2,1,4,3,@d,1,'waiting',TIMESTAMP(@d,'00:45'),NULL,NULL,2),
(3,1,2,NULL,@d,2,'waiting',TIMESTAMP(@d,'00:55'),NULL,NULL,2);
INSERT INTO queue_status_logs (ticket_id,changed_by,old_status,new_status) VALUES
(1,2,NULL,'waiting'),(1,3,'waiting','called'),(1,3,'called','in_progress'),(1,3,'in_progress','done'),
(2,2,NULL,'waiting'),(3,2,NULL,'waiting');

-- 6. Khám, đơn thuốc, cấp phát, hóa đơn (lượt khám hôm qua của BN000001)
INSERT INTO icd10_codes VALUES
('J00','Viêm mũi họng cấp (cảm thường)'),('J02.9','Viêm họng cấp, không đặc hiệu'),
('J20.9','Viêm phế quản cấp, không đặc hiệu'),('I10','Tăng huyết áp vô căn'),
('E11.9','Đái tháo đường típ 2 không biến chứng'),('K29.7','Viêm dạ dày, không đặc hiệu');

INSERT INTO medical_records (id,patient_id,doctor_id,appointment_id,visit_date,chief_complaint,symptoms,vitals_json,conclusion,plan,follow_up_date,status) VALUES
(1,1,1,1,TIMESTAMP(@d - INTERVAL 1 DAY,'01:00'),'Sốt, đau họng','Sốt nhẹ, đau rát họng 2 ngày',
 '{"pulse":82,"bp":"120/80","temp":37.9,"weight":65}','Viêm họng cấp','Uống đủ nước, súc miệng nước muối',@d + INTERVAL 6 DAY,'confirmed');
INSERT INTO record_diagnoses (record_id,icd10_code,is_primary) VALUES (1,'J02.9',1);

INSERT INTO prescriptions (id,record_id,doctor_id,patient_id,status,note) VALUES
(1,1,1,1,'dispensed','Không dùng Amoxicillin (dị ứng)');
INSERT INTO prescription_items (id,prescription_id,medicine_id,unit_id,quantity,quantity_base,dosage,days,unit_price) VALUES
(1,1,1,2,1,10,'1 viên khi sốt trên 38,5°C, cách nhau tối thiểu 6 giờ',3,1000),
(2,1,5,10,1,1,'Súc họng ngày 3 lần',5,10000);

INSERT INTO medicine_dispensing (id,prescription_id,dispensed_by) VALUES (1,1,6);
INSERT INTO dispensing_items (id,dispensing_id,prescription_item_id,batch_id,quantity_base,unit_price) VALUES
(1,1,1,1,10,1000),(2,1,2,6,1,10000);
INSERT INTO stock_transactions (batch_id,txn_type,qty_delta,dispensing_item_id,created_by) VALUES
(1,'dispense',-10,1,6),(6,'dispense',-1,2,6);

INSERT INTO invoices (id,invoice_code,patient_id,record_id,subtotal,discount,total,status,created_by) VALUES
(1,'HD000001',1,1,170000,0,170000,'paid',2);
INSERT INTO invoice_items (invoice_id,item_type,service_id,medicine_id,description,quantity,unit_price,line_total) VALUES
(1,'service',1,NULL,'Khám nội tổng quát',1,150000,150000),
(1,'medicine',NULL,1,'Paracetamol 500',10,1000,10000),
(1,'medicine',NULL,5,'Nước muối sinh lý 0,9%',1,10000,10000);
INSERT INTO payments (invoice_id,method,amount,received_by) VALUES (1,'cash',170000,2);

-- 7. AI, SOS, thông báo
INSERT INTO clinic_knowledge (topic,title,content,updated_by) VALUES
('gio_lam_viec','Giờ làm việc','Sáng 08:00-11:30, chiều 13:30-17:00.',1),
('bang_gia','Giá khám','Nội tổng quát 150.000đ; Nhi 180.000đ; Tai Mũi Họng 170.000đ.',1),
('quy_trinh','Quy trình khám','Đặt lịch, check-in tại quầy lễ tân, chờ gọi số, khám, nhận thuốc và thanh toán.',1),
('chuyen_khoa','Chuyên khoa','Nội tổng quát, Nhi khoa, Tai Mũi Họng.',1);

INSERT INTO emergency_requests (id,request_code,contact_name,contact_phone,message,location_text,status,due_at) VALUES
(1,'SOS000001','Người nhà (demo)','0900000301','Người thân khó thở','Ngõ 1, Cầu Giấy (demo)','new',UTC_TIMESTAMP() + INTERVAL 5 MINUTE);
INSERT INTO emergency_status_logs (request_id,new_status,note) VALUES (1,'new','Tạo yêu cầu');

INSERT INTO notifications (user_id,type,title,body,delivery_status) VALUES
(7,'appointment_confirmed','Lịch hẹn đã xác nhận','Lịch LH000006 đã được xác nhận.','simulated');

COMMIT;