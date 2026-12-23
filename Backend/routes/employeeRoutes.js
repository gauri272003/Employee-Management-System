/**
 * Employee routes (login required; mounted after requireLogin)
 */
const express = require('express');
const router = express.Router();
const employeeController = require('../controllers/employeeController');
const { renderDashboard } = require('../controllers/dashboardController');
const { requirePermission } = require('../middleware/auth');

const manage = requirePermission('manageEmployees');

router.get('/', renderDashboard);

router.get('/employees/add', manage, employeeController.renderAddForm);
router.get('/employees', employeeController.getAllEmployees);
router.get('/employees/export', requirePermission('viewTeam'), employeeController.exportEmployees);
router.get('/employees/:id', employeeController.getEmployeeProfile);
router.get('/employees/:id/edit', manage, employeeController.renderEditForm);

router.post('/employees', manage, employeeController.addEmployee);
router.put('/employees/:id', manage, employeeController.updateEmployee);
router.delete('/employees/:id', manage, employeeController.deleteEmployee);

router.get('/api/employees/stats', employeeController.getEmployeeStats);

module.exports = router;
