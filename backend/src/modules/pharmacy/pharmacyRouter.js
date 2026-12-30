import express from 'express';
import { authenToken, authorizeRoles } from '../../middlewares/authMiddleware.js';
import {
    listSuppliers,
    createSupplier,
    updateSupplier,
    listActiveIngredients,
    createActiveIngredient,
    listMedicines,
    listLowStockMedicines,
    getMedicineById,
    createMedicine,
    updateMedicine,
    listAllMedicineBatches,
    listMedicineBatches,
    createMedicineBatch,
    listStockTransactions,
    createStockTransaction
} from './pharmacyController.js';
import {
    getDispensingById,
    cancelDispensing
} from './prescriptionController.js';

const router = express.Router();

// =====================================================================
// 1. NHÀ CUNG CẤP (suppliers)
// =====================================================================
// GET /suppliers - Lấy danh sách nhà cung cấp (Quyền: pharmacist, admin)
router.get(
    '/suppliers',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    listSuppliers
);
// POST /suppliers - Tạo nhà cung cấp thuốc mới (Quyền: pharmacist, admin)
router.post(
    '/suppliers',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createSupplier
);
// PATCH /suppliers/:id - Cập nhật thông tin nhà cung cấp (Quyền: pharmacist, admin)
router.patch(
    '/suppliers/:id',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    updateSupplier
);

// =====================================================================
// 2. DANH MỤC HOẠT CHẤT (active_ingredients)
// =====================================================================
// GET /active-ingredients - Tra cứu danh mục hoạt chất (Quyền: doctor, pharmacist, admin)
router.get(
    '/active-ingredients',
    authenToken,
    authorizeRoles('doctor', 'pharmacist', 'admin'),
    listActiveIngredients
);
// POST /active-ingredients - Thêm hoạt chất mới vào danh mục (Quyền: pharmacist, admin)
router.post(
    '/active-ingredients',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createActiveIngredient
);

// =====================================================================
// 3. DANH MỤC THUỐC (đặt /medicines/low-stock TRƯỚC /medicines/:id để tránh xung đột param)
// =====================================================================
// GET /medicines/low-stock - Lấy danh sách thuốc tồn kho thấp <= min_stock (Quyền: pharmacist, admin)
router.get(
    '/medicines/low-stock',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    listLowStockMedicines
);
// GET /medicines - Tra cứu danh mục thuốc kèm tồn kho khả dụng (Quyền: doctor, pharmacist, receptionist, admin)
router.get(
    '/medicines',
    authenToken,
    authorizeRoles('doctor', 'pharmacist', 'receptionist', 'admin'),
    listMedicines
);
// POST /medicines - Tạo thuốc mới kèm đơn vị tính & hoạt chất (Quyền: pharmacist, admin)
router.post(
    '/medicines',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createMedicine
);
// GET /medicines/:id - Xem chi tiết thuốc, đơn vị, hoạt chất, lịch sử giá và lô tồn (Quyền: doctor, pharmacist, receptionist, admin)
router.get(
    '/medicines/:id',
    authenToken,
    authorizeRoles('doctor', 'pharmacist', 'receptionist', 'admin'),
    getMedicineById
);
// PATCH /medicines/:id - Cập nhật thông tin thuốc & giá bán/BHYT (Quyền: pharmacist, admin)
router.patch(
    '/medicines/:id',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    updateMedicine
);

// =====================================================================
// 4. LÔ THUỐC & SỔ KHO (medicine_batches & stock_transactions)
// =====================================================================
// GET /medicine-batches - Lấy toàn bộ lô thuốc toàn kho theo thứ tự FEFO (Quyền: pharmacist, admin)
router.get(
    '/medicine-batches',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    listAllMedicineBatches
);
// GET /medicines/:id/batches - Lấy danh sách lô thuốc của 1 thuốc (Quyền: pharmacist, admin)
router.get(
    '/medicines/:id/batches',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    listMedicineBatches
);
// POST /medicine-batches - Nhập lô thuốc mới và ghi bút toán nhập kho (Quyền: pharmacist, admin)
router.post(
    '/medicine-batches',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createMedicineBatch
);
// GET /stock-transactions - Tra cứu lịch sử giao dịch sổ kho (Quyền: pharmacist, admin)
router.get(
    '/stock-transactions',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    listStockTransactions
);
// POST /stock-transactions - Ghi nhận giao dịch kho thủ công: import/adjust/dispose (Quyền: pharmacist, admin)
router.post(
    '/stock-transactions',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createStockTransaction
);

// =====================================================================
// 5. CHI TIẾT & HỦY PHIẾU CẤP PHÁT THUỐC (medicine_dispensing)
// =====================================================================
// GET /dispensings/:id - Xem chi tiết phiếu cấp phát thuốc (Quyền: pharmacist, doctor, admin)
router.get(
    '/dispensings/:id',
    authenToken,
    authorizeRoles('pharmacist', 'doctor', 'admin'),
    getDispensingById
);
// POST /dispensings/:id/cancel - Hủy phiếu cấp phát và hoàn tồn kho (Quyền: pharmacist, admin)
router.post(
    '/dispensings/:id/cancel',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    cancelDispensing
);

export default router;
