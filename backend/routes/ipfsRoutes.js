const express = require('express');
const multer = require('multer');
const router = express.Router();

const { protect, optionalProtect } = require('../middleware/auth');
const { authorize } = require('../middleware/roles');
const controller = require('../controllers/ipfsController');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

const handleUpload = (req, res, next) => {
  upload.single('file')(req, res, (error) => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ success: false, message: 'File exceeds the 10 MB IPFS upload limit', code: 'ipfs-file-too-large' });
    }
    return res.status(400).json({ success: false, message: error.message || 'Invalid file upload', code: 'ipfs-upload-invalid' });
  });
};

router.get('/status', controller.getStatus);

router.post(
  '/upload',
  protect,
  authorize('Farmer', 'Distributor', 'Transport', 'Retailer', 'Admin'),
  handleUpload,
  controller.uploadDocument
);

router.get('/:cid/content', optionalProtect, controller.getContent);
router.get('/:cid/metadata', protect, controller.getMetadata);
router.post('/:cid/verify', protect, controller.verifyDocument);
router.post('/:cid/pin', protect, authorize('Admin'), controller.pinDocument);

module.exports = router;
