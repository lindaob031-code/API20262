import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

// importar las rutas
import clientesRoutes from './routes/clientes.routes.js';
import productosRoutes from './routes/productos.routes.js';
import pedidosRoutes from './routes/pedidos.routes.js';
import authRoutes from './routes/auth.routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

// permisos CORS
const corsOptions = {
    origin: "*",
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true
};
app.use(cors(corsOptions));

// archivos estáticos subidos (imágenes)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// indicar las rutas
app.use('/api', clientesRoutes);
app.use('/api', productosRoutes);
app.use('/api', pedidosRoutes);
app.use('/api', authRoutes);

app.use((req, resp, next) => {
    resp.status(404).json({
        message: "endpoint not found"
    });
});

export default app;