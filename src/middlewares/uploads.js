import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';

const rutaActual = fileURLToPath(import.meta.url);
const carpetaMiddleware = path.dirname(rutaActual);
const carpetaDestino = path.join(carpetaMiddleware, '../uploads');

const EXTENSIONES_PERMITIDAS = new Set(['.jpeg', '.jpg', '.png', '.gif']);
const MIMES_PERMITIDOS = new Set(['image/jpeg', 'image/png', 'image/gif']);
const LIMITE_BYTES = 2 * 1024 * 1024; // 2 MB

const almacenamiento = multer.diskStorage({
    destination: (_req, _file, callback) => {
        callback(null, carpetaDestino);
    },
    filename: (_req, archivo, callback) => {
        const ext = path.extname(archivo.originalname).toLowerCase();
        const baseLimpia = path
            .basename(archivo.originalname, ext)
            .replace(/[^a-zA-Z0-9_-]/g, '_')
            .slice(0, 40);
        const marcaTemporal = `${Date.now()}_${Math.round(Math.random() * 1e4)}`;
        callback(null, `${marcaTemporal}-${baseLimpia || 'img'}${ext}`);
    }
});

const validarImagen = (_req, archivo, callback) => {
    const ext = path.extname(archivo.originalname).toLowerCase();
    const mimeOk = MIMES_PERMITIDOS.has(archivo.mimetype);
    const extOk = EXTENSIONES_PERMITIDAS.has(ext);

    if (mimeOk && extOk) {
        return callback(null, true);
    }
    return callback(new Error('Formato no válido: solo se aceptan JPG, JPEG, PNG o GIF'));
};

const cargadorArchivos = multer({
    storage: almacenamiento,
    fileFilter: validarImagen,
    limits: { fileSize: LIMITE_BYTES }
});

export default cargadorArchivos;