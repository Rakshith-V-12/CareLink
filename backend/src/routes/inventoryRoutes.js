const express = require('express');
const authenticate = require('../middleware/authMiddleware');
const authorizeRoles = require('../middleware/roleMiddleware');
const validateRequest = require('../middleware/validateRequest');
const inventoryController = require('../controllers/inventoryController');
const { ROLES } = require('../config/roles');
const {
  browseMedicinesValidation,
  addInventoryValidation,
  bulkAddInventoryValidation,
  inventoryIdParamValidation,
  updateInventoryValidation,
} = require('../validators/inventoryValidator');

const router = express.Router();

// Browse available medicines across pharmacies
router.get(
  '/medicines',
  authenticate,
  authorizeRoles(ROLES.PATIENT, ROLES.DOCTOR, ROLES.PHARMACIST),
  browseMedicinesValidation,
  validateRequest,
  inventoryController.browseMedicines
);

// Pharmacy-owned inventory management
router.get(
  '/pharmacy/inventory',
  authenticate,
  authorizeRoles(ROLES.PHARMACIST),
  inventoryController.listPharmacyInventory
);

router.post(
  '/pharmacy/inventory/bulk',
  authenticate,
  authorizeRoles(ROLES.PHARMACIST),
  bulkAddInventoryValidation,
  validateRequest,
  inventoryController.bulkAddInventoryItems
);

router.post(
  '/pharmacy/inventory',
  authenticate,
  authorizeRoles(ROLES.PHARMACIST),
  addInventoryValidation,
  validateRequest,
  inventoryController.addInventoryItem
);

router.put(
  '/pharmacy/inventory/:inventoryId',
  authenticate,
  authorizeRoles(ROLES.PHARMACIST),
  updateInventoryValidation,
  validateRequest,
  inventoryController.updateInventoryItem
);

router.delete(
  '/pharmacy/inventory/:inventoryId',
  authenticate,
  authorizeRoles(ROLES.PHARMACIST),
  inventoryIdParamValidation,
  validateRequest,
  inventoryController.deleteInventoryItem
);

module.exports = router;
