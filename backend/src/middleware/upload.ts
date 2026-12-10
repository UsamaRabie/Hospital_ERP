import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryStorage } from 'multer-storage-cloudinary';

/* The declared Content-Type is attacker-controlled, so the file name extension
   is checked against the same allowlist. Cloudinary then re-detects the real
   format of the asset before storing it. */
const extensionOf = (name: string): string => {
  const parts = String(name || '').toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
};

const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];
const FILE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'doc', 'docx', 'xls', 'xlsx'];

const imageStorage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: async () => ({
    folder: 'doctors-zone',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    transformation: [{ width: 500, height: 500, crop: 'limit' }],
  }),
});

const fileStorage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: async (req, file) => {
    const isRaw = file.mimetype.includes('word') || file.mimetype.includes('spreadsheet') || file.mimetype.includes('excel') || file.mimetype.includes('officedocument') || file.mimetype.includes('pdf');
    return {
      folder: 'doctors-zone/lab-results',
      allowed_formats: ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'doc', 'docx', 'xls', 'xlsx'],
      resource_type: isRaw ? 'raw' : 'image',
    };
  },
});

const uploadImage = multer({
  storage: imageStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/') && IMAGE_EXTENSIONS.includes(extensionOf(file.originalname))) {
      cb(null, true);
    } else {
      const e = new Error('يرجى رفع صورة فقط') as Error & { statusCode: number };
      e.statusCode = 400;
      cb(e);
    }
  },
});

const uploadFile = multer({
  storage: fileStorage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
    if (allowed.includes(file.mimetype) && FILE_EXTENSIONS.includes(extensionOf(file.originalname))) {
      cb(null, true);
    } else {
      const e = new Error('صيغة الملف غير مدعومة. المدعوم: صور، PDF، Word، Excel') as Error & { statusCode: number };
      e.statusCode = 400;
      cb(e);
    }
  },
});

export const uploadSingleImage = uploadImage.single('image');
export const uploadMultipleImages = uploadImage.array('images', 5);
export const uploadLabFile = uploadFile.single('file');
