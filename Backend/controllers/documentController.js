/**
 * Documents: upload ID proofs, offer letters, ... (stored in MongoDB)
 */
const mongoose = require('mongoose');
const multer = require('multer');
const DocumentModel = require('../models/Document');
const Employee = require('../models/Employee');
const { can } = require('../middleware/auth');
const { logActivity } = require('../utils/activity');

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };

// Keep the upload in memory, then save it to MongoDB
exports.upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => cb(null, Boolean(ALLOWED[file.mimetype])),
}).single('file');

const go = (res, path, type, msg) => res.redirect(`${path}${path.includes('?') ? '&' : '?'}${type}=${encodeURIComponent(msg)}`);

// Check the first bytes so a renamed file can't pretend to be a PDF / image
const looksLike = (buf, mime) => {
  if (!buf || buf.length < 4) return false;
  if (mime === 'application/pdf') return buf.slice(0, 4).toString() === '%PDF';
  if (mime === 'image/png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (mime === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8;
  return false;
};

exports.list = async (req, res) => {
  try {
    const isHr = can(req.user, 'manageDocuments');
    const filter = {};
    if (!isHr) filter.employee = req.user.id;
    else if (mongoose.isValidObjectId(req.query.employee)) filter.employee = req.query.employee;
    const [documents, employees] = await Promise.all([
      DocumentModel.find(filter).populate('employee', 'name employeeId').sort({ createdAt: -1 }).limit(300),
      isHr ? Employee.find({ isDeleted: false }).select('name employeeId').sort({ name: 1 }) : [],
    ]);
    res.render('documents', {
      title: 'Documents',
      documents: documents.filter((d) => d.employee),
      employees,
      isHr,
      selected: req.query.employee || '',
      types: DocumentModel.TYPES,
      success: req.query.success,
      error: req.query.error,
    });
  } catch (error) {
    console.error('Documents Error:', error);
    res.status(500).render('error', { message: 'Error loading documents', error: error.message });
  }
};

exports.create = (req, res) => {
  exports.upload(req, res, async (err) => {
    const back = req.body && req.body.back === 'profile' && mongoose.isValidObjectId(req.body.employee) ? `/employees/${req.body.employee}` : '/documents';
    try {
      if (err) return go(res, back, 'error', err.code === 'LIMIT_FILE_SIZE' ? 'File is larger than 2 MB' : 'Upload failed');
      if (!req.file) return go(res, back, 'error', 'Choose a PDF, JPG or PNG file');
      if (!looksLike(req.file.buffer, req.file.mimetype)) return go(res, back, 'error', "That file isn't a real PDF, JPG or PNG");

      const isHr = can(req.user, 'manageDocuments');
      const employeeId = isHr ? req.body.employee : req.user.id;
      if (!mongoose.isValidObjectId(employeeId) || !(await Employee.exists({ _id: employeeId, isDeleted: false }))) {
        return go(res, back, 'error', 'Choose an employee');
      }
      const type = DocumentModel.TYPES[req.body.type] ? req.body.type : 'other';
      const title = String(req.body.title || DocumentModel.TYPES[type]).trim().slice(0, 120);
      const safeName = String(req.file.originalname || 'document').replace(/[^\w.\- ]+/g, '_').slice(0, 100);

      const doc = await DocumentModel.create({
        employee: employeeId,
        type,
        title,
        fileName: safeName,
        mimeType: req.file.mimetype,
        size: req.file.size,
        data: req.file.buffer,
        uploadedBy: req.user.name,
      });
      await logActivity(req, 'uploaded', 'Document', doc._id, `${title} (${safeName})`);
      go(res, back, 'success', 'Document uploaded');
    } catch (error) {
      console.error('Upload Error:', error);
      go(res, back, 'error', 'Could not upload document');
    }
  });
};

// Load a document the user may open
const loadDoc = async (req, withData = false) => {
  if (!mongoose.isValidObjectId(req.params.id)) return null;
  const query = DocumentModel.findById(req.params.id);
  if (withData) query.select('+data');
  const doc = await query;
  if (!doc) return null;
  const own = req.user.id && String(doc.employee) === String(req.user.id);
  return own || can(req.user, 'manageDocuments') ? doc : null;
};

exports.download = async (req, res) => {
  const doc = await loadDoc(req, true);
  if (!doc) return res.status(404).render('error', { message: 'Document not found', error: '' });
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('Content-Disposition', `${req.query.download ? 'attachment' : 'inline'}; filename="${doc.fileName.replace(/"/g, '')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(doc.data);
};

exports.remove = async (req, res) => {
  const back = req.body && req.body.back === 'profile' && mongoose.isValidObjectId(req.body.employee) ? `/employees/${req.body.employee}` : '/documents';
  try {
    const doc = await loadDoc(req);
    if (!doc) return go(res, back, 'error', 'Document not found');
    // Employees may delete only what they uploaded themselves
    if (!can(req.user, 'manageDocuments') && doc.uploadedBy !== req.user.name) {
      return go(res, back, 'error', 'Only HR can delete this document');
    }
    await doc.deleteOne();
    await logActivity(req, 'deleted', 'Document', doc._id, doc.title);
    go(res, back, 'success', 'Document deleted');
  } catch (error) {
    go(res, back, 'error', 'Could not delete document');
  }
};
