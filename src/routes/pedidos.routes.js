import { Router } from 'express';
import {
    getPedidos,
    getPedidoxId,
    postPedido,
    putPedido,
    patchPedido,
    deletePedido
} from '../controladores/pedidosCtrl.js';

const rutasPedidos = Router();

// Endpoints de gestión de pedidos
rutasPedidos.route('/pedidos')
    .get(getPedidos)
    .post(postPedido);

rutasPedidos.route('/pedidos/:id')
    .get(getPedidoxId)
    .put(putPedido)
    .patch(patchPedido)
    .delete(deletePedido);

export default rutasPedidos;