const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const config = require('../config');
const { ah, HttpError } = require('../utils/http');

fs.mkdirSync(config.uploadDir, { recursive: true });

const ALLOWED = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.doc', '.docx', '.xlsx', '.xls', '.csv'];

const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadDir,
    // Random names so file URLs cannot be guessed
    filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED.includes(ext)) return cb(new HttpError(400, `File type ${ext} is not allowed.`));
    cb(null, true);
  },
});

const router = express.Router();
router.post('/', upload.single('file'), ah(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'No file received.');
  res.json({ url: `/uploads/${req.file.filename}`, name: req.file.originalname, size: req.file.size, type: path.extname(req.file.originalname).slice(1).toLowerCase() });
}));

module.exports = { router, upload };
