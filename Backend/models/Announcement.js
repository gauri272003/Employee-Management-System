/**
 * Company announcement shown on everyone's dashboard
 */
const mongoose = require('mongoose');

const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, required: [true, 'Title is required'], maxlength: 120 },
    body: { type: String, trim: true, required: [true, 'Message is required'], maxlength: 2000 },
    pinned: { type: Boolean, default: false },
    postedBy: { type: String, default: '' },
  },
  { timestamps: true }
);

announcementSchema.index({ pinned: -1, createdAt: -1 });

module.exports = mongoose.model('Announcement', announcementSchema);
