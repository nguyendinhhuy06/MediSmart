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

// 1. Nhà cung cấp (suppliers)
router.get(
    '/suppliers',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    listSuppliers
);
router.post(
    '/suppliers',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createSupplier
);
router.patch(
    '/suppliers/:id',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    updateSupplier
);

// 2. Danh mục hoạt chất (active_ingredients)
router.get(
    '/active-ingredients',
    authenToken,
    authorizeRoles('doctor', 'pharmacist', 'admin'),
    listActiveIngredients
);
router.post(
    '/active-ingredients',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createActiveIngredient
);

// 3. Danh mục thuốc (đặt /medicines/low-stock TRƯỚC /medicines/:id)
router.get(
    '/medicines/low-stock',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    listLowStockMedicines
);
router.get(
    '/medicines',
    authenToken,
    authorizeRoles('doctor', 'pharmacist', 'receptionist', 'admin'),
    listMedicines
);
router.post(
    '/medicines',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createMedicine
);
router.get(
    '/medicines/:id',
    authenToken,
    authorizeRoles('doctor', 'pharmacist', 'receptionist', 'admin'),
    getMedicineById
);
router.patch(
    '/medicines/:id',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    updateMedicine
);

// 4. Lô thuốc & Sổ kho (medicine_batches & stock_transactions)
router.get(
    '/medicine-batches',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    listAllMedicineBatches
);
router.get(
    '/medicines/:id/batches',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    listMedicineBatches
);
router.post(
    '/medicine-batches',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createMedicineBatch
);
router.get(
    '/stock-transactions',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    listStockTransactions
);
router.post(
    '/stock-transactions',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    createStockTransaction
);

// 5. Chi tiết & hủy phiếu cấp phát thuốc (medicine_dispensing)
router.get(
    '/dispensings/:id',
    authenToken,
    authorizeRoles('pharmacist', 'doctor', 'admin'),
    getDispensingById
);
router.post(
    '/dispensings/:id/cancel',
    authenToken,
    authorizeRoles('pharmacist', 'admin'),
    cancelDispensing
);

export default router;
