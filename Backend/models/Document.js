/**
 * Uploaded document (ID proof, offer letter, ...). The file is stored in MongoDB
 * because Render's free disk is wiped on every deploy.
 */
const mongoose = require('mongoose');

const DOC_TYPES = {
  id_proof: 'ID proof',
  address_proof: 'Address proof',
  offer_letter: 'Offer letter',
  education: 'Education certificate',
  experience: 'Experience letter',
  relieving_letter: 'Relieving letter',
  experience_letter: 'Experience certificate',
  other: 'Other',
};

const documentSchema = new mongoose.Schema(
  {
    employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
    type: { type: String, enum: Object.keys(DOC_TYPES), default: 'other' },
    title: { type: String, trim: true, required: true, maxlength: 120 },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true, select: false },
    uploadedBy: { type: String, default: '' },
  },
  { timestamps: true }
);

documentSchema.index({ employee: 1, createdAt: -1 });
documentSchema.statics.TYPES = DOC_TYPES;

module.exports = mongoose.model('Document', documentSchema);
