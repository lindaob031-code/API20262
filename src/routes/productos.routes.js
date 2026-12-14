import { Router } from "express";
import {
    getProductos, getProductoxId, postProducto, putProducto,
    patchProducto, deleteProducto
} from "../controladores/productosCtrl.js";

const router = Router();

//lista productos
router.get('/productos', getProductos);

// buscar producto x id
router.get('/productos/:id', getProductoxId);

//insertar producto
router.post('/productos', postProducto);

//modificar producto con put
router.put('/productos/:id', putProducto);

//modificar producto con patch
router.patch('/productos/:id', patchProducto);

//delete producto
router.delete('/productos/:id', deleteProducto);

export default router;