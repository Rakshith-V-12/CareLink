const asyncHandler = require('../utils/asyncHandler');
const inventoryService = require('../services/inventoryService');

const browseMedicines = asyncHandler(async (req, res) => {
  const items = await inventoryService.browseAvailableMedicines({
    search: req.query.search,
    category: req.query.category,
    pharmacy_id: req.query.pharmacy_id,
  });
  return res.status(200).json({
    success: true,
    message: 'Available medicines retrieved successfully',
    data: items,
  });
});

const listPharmacyInventory = asyncHandler(async (req, res) => {
  const items = await inventoryService.listPharmacyInventory(req.user.profile_id);
  return res.status(200).json({
    success: true,
    message: 'Pharmacy inventory retrieved successfully',
    data: items,
  });
});

const addInventoryItem = asyncHandler(async (req, res) => {
  const item = await inventoryService.addInventoryItem(req.user.profile_id, req.body);
  return res.status(201).json({
    success: true,
    message: 'Medicine added to pharmacy inventory',
    data: item,
  });
});

const updateInventoryItem = asyncHandler(async (req, res) => {
  const item = await inventoryService.updateInventoryItem(
    req.user.profile_id,
    req.params.inventoryId,
    req.body
  );
  return res.status(200).json({
    success: true,
    message: 'Inventory item updated successfully',
    data: item,
  });
});

const deleteInventoryItem = asyncHandler(async (req, res) => {
  await inventoryService.deleteInventoryItem(req.user.profile_id, req.params.inventoryId);
  return res.status(200).json({
    success: true,
    message: 'Inventory item removed successfully',
    data: null,
  });
});

const bulkAddInventoryItems = asyncHandler(async (req, res) => {
  const result = await inventoryService.bulkAddInventoryItems(req.user.profile_id, req.body.items);
  return res.status(201).json({
    success: true,
    message: `${result.count} medicine(s) saved to pharmacy inventory`,
    data: result,
  });
});

module.exports = {
  browseMedicines,
  listPharmacyInventory,
  addInventoryItem,
  bulkAddInventoryItems,
  updateInventoryItem,
  deleteInventoryItem,
};
