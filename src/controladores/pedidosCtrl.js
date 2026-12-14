import { conmysql } from '../bd.js';

// Activa o desactiva el control y devolución de stock en productos
const AJUSTAR_STOCK = false;

const ESTADOS_VALIDOS = ['PENDIENTE', 'APROBADO', 'ENTREGADO', 'CANCELADO'];
const ESTADO_POR_DEFECTO = 'PENDIENTE';

const numAleatorio = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const dosDecimales = (valor) => Math.round(valor * 100) / 100;

class ExcepcionAPI extends Error {
    constructor(statusCode, msg) {
        super(msg);
        this.statusCode = statusCode;
    }
}

const manejarFallo = (res, err) => {
    if (err instanceof ExcepcionAPI) {
        return res.status(err.statusCode).json({ ok: false, error: err.message });
    }
    console.error('[pedidosCtrl]:', err);
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
        return res.status(400).json({
            ok: false,
            error: 'Referencia inválida: verifique cli_id, usr_id o prod_id'
        });
    }
    const payload = { ok: false, error: 'Fallo interno al procesar la solicitud' };
    if (process.env.NODE_ENV !== 'production') {
        payload.detalle = err.sqlMessage || err.message;
    }
    return res.status(500).json(payload);
};

const abrirTx = async () =>
    typeof conmysql.getConnection === 'function' ? await conmysql.getConnection() : conmysql;

const cerrarTx = (conn) => {
    if (conn && conn !== conmysql && typeof conn.release === 'function') conn.release();
};

const QUERY_CABECERA = `
    SELECT
        p.ped_id, p.ped_numero, p.cli_id, c.cli_nombre,
        p.usr_id, u.usr_nombre, p.ped_fecha, p.ped_estado,
        p.ped_observacion, p.ped_fecha_actualizacion,
        COALESCE((SELECT SUM(d.det_cantidad) FROM pedidos_detalle d WHERE d.ped_id = p.ped_id), 0) AS unidades,
        COALESCE((SELECT SUM(d.det_subtotal) FROM pedidos_detalle d WHERE d.ped_id = p.ped_id), 0) AS total
    FROM pedidos p
    LEFT JOIN clientes c ON c.cli_id = p.cli_id
    LEFT JOIN usuarios u ON u.usr_id = p.usr_id
`;

const normalizarCabecera = (fila) => ({
    ...fila,
    unidades: Number(fila.unidades),
    total: Number(fila.total)
});

const buscarPedidoCompleto = async (pedidoId) => {
    const [cabecera] = await conmysql.query(`${QUERY_CABECERA} WHERE p.ped_id = ?`, [pedidoId]);
    if (!cabecera.length) return null;

    const [items] = await conmysql.query(
        `SELECT
            d.det_id, d.prod_id, pr.prod_codigo, pr.prod_nombre,
            d.det_cantidad, d.det_precio, d.det_subtotal
         FROM pedidos_detalle d
         LEFT JOIN productos pr ON pr.prod_id = d.prod_id
         WHERE d.ped_id = ?
         ORDER BY d.det_id ASC`,
        [pedidoId]
    );

    return {
        ...normalizarCabecera(cabecera[0]),
        detalle: items.map((item) => ({
            ...item,
            det_precio: Number(item.det_precio),
            det_subtotal: Number(item.det_subtotal)
        }))
    };
};

const consolidarItems = (lista) => {
    const acumulado = new Map();
    lista.forEach((entrada, idx) => {
        const prod_id = Number(entrada?.prod_id);
        const cantidad = Number(entrada?.det_cantidad ?? 1);
        if (!Number.isInteger(prod_id) || prod_id <= 0) {
            throw new ExcepcionAPI(400, `Ítem #${idx}: prod_id no es válido`);
        }
        if (!Number.isInteger(cantidad) || cantidad <= 0) {
            throw new ExcepcionAPI(400, `Ítem #${idx}: det_cantidad debe ser mayor a 0`);
        }
        acumulado.set(prod_id, (acumulado.get(prod_id) ?? 0) + cantidad);
    });
    return Array.from(acumulado, ([prod_id, cantidad]) => ({ prod_id, cantidad }));
};

export const getPedidos = async (req, res) => {
    try {
        const { estado, cli_id } = req.query;
        const filtros = [];
        const params = [];

        if (estado) {
            filtros.push('p.ped_estado = ?');
            params.push(String(estado).trim().toUpperCase());
        }
        if (cli_id) {
            filtros.push('p.cli_id = ?');
            params.push(cli_id);
        }

        const clausulaWhere = filtros.length ? ` WHERE ${filtros.join(' AND ')}` : '';
        const [registros] = await conmysql.query(
            `${QUERY_CABECERA}${clausulaWhere} ORDER BY p.ped_id DESC`,
            params
        );

        return res.json({
            total: registros.length,
            data: registros.map(normalizarCabecera)
        });
    } catch (err) {
        return manejarFallo(res, err);
    }
};

export const getPedidoxId = async (req, res) => {
    try {
        const pedido = await buscarPedidoCompleto(req.params.id);
        if (!pedido) {
            return res.status(404).json({ ok: false, error: 'No existe un pedido con ese ID' });
        }
        return res.json(pedido);
    } catch (err) {
        return manejarFallo(res, err);
    }
};

export const postPedido = async (req, res) => {
    const datos = req.body ?? {};
    let conn;

    try {
        if (datos.detalle !== undefined && !Array.isArray(datos.detalle)) {
            throw new ExcepcionAPI(400, 'El campo detalle debe ser un arreglo de { prod_id, det_cantidad }');
        }

        const estadoFinal = String(datos.ped_estado ?? ESTADO_POR_DEFECTO).toUpperCase();
        if (!ESTADOS_VALIDOS.includes(estadoFinal)) {
            throw new ExcepcionAPI(400, `Estado no permitido. Use: ${ESTADOS_VALIDOS.join(', ')}`);
        }

        conn = await abrirTx();
        await conn.beginTransaction();

        let clienteId = datos.cli_id;
        if (clienteId) {
            const [existeCli] = await conn.query('SELECT cli_id FROM clientes WHERE cli_id = ?', [clienteId]);
            if (!existeCli.length) throw new ExcepcionAPI(400, 'El cliente especificado no existe');
        } else {
            const [cliAzar] = await conn.query('SELECT cli_id FROM clientes ORDER BY RAND() LIMIT 1');
            if (!cliAzar.length) throw new ExcepcionAPI(400, 'No hay clientes disponibles en el sistema');
            clienteId = cliAzar[0].cli_id;
        }

        let usuarioId = req.usuario?.id ?? req.usuario?.usr_id ?? datos.usr_id;
        if (!usuarioId) {
            const [primerUsr] = await conn.query('SELECT usr_id FROM usuarios ORDER BY usr_id ASC LIMIT 1');
            usuarioId = primerUsr[0]?.usr_id ?? null;
        }

        let listaProductos;
        if (Array.isArray(datos.detalle) && datos.detalle.length > 0) {
            listaProductos = consolidarItems(datos.detalle);
        } else {
            const [activos] = await conn.query(
                'SELECT prod_id FROM productos WHERE prod_activo = 1 ORDER BY RAND() LIMIT ?',
                [numAleatorio(1, 3)]
            );
            if (!activos.length) throw new ExcepcionAPI(400, 'No hay productos activos para generar el pedido');
            listaProductos = activos.map((p) => ({ prod_id: p.prod_id, cantidad: numAleatorio(1, 5) }));
        }

        const filasDetalle = [];
        for (const item of listaProductos) {
            const lockSql = AJUSTAR_STOCK ? ' FOR UPDATE' : '';
            const [prodRows] = await conn.query(
                `SELECT prod_id, prod_nombre, prod_precio, prod_stock, prod_activo
                 FROM productos WHERE prod_id = ?${lockSql}`,
                [item.prod_id]
            );
            if (!prodRows.length) throw new ExcepcionAPI(400, `Producto ID ${item.prod_id} no encontrado`);

            const prod = prodRows[0];
            if (!prod.prod_activo) {
                throw new ExcepcionAPI(400, `El producto "${prod.prod_nombre}" está inactivo`);
            }
            if (AJUSTAR_STOCK && prod.prod_stock < item.cantidad) {
                throw new ExcepcionAPI(
                    400,
                    `Sin stock suficiente para "${prod.prod_nombre}" (disponible: ${prod.prod_stock})`
                );
            }

            const precioUnitario = Number(prod.prod_precio);
            filasDetalle.push({
                prod_id: item.prod_id,
                cantidad: item.cantidad,
                precio: precioUnitario,
                subtotal: dosDecimales(precioUnitario * item.cantidad)
            });
        }

        const gestion = new Date().getFullYear();
        const [[consecutivo]] = await conn.query(
            `SELECT COALESCE(MAX(CAST(SUBSTRING(ped_numero, 10) AS UNSIGNED)), 0) + 1 AS correlativo
             FROM pedidos WHERE ped_numero LIKE ?`,
            [`PED-${gestion}-%`]
        );
        const numeroOrden = `PED-${gestion}-${String(consecutivo.correlativo).padStart(4, '0')}`;

        const [insertCab] = await conn.query(
            `INSERT INTO pedidos (
                ped_numero, cli_id, usr_id, ped_fecha,
                ped_estado, ped_observacion, ped_fecha_actualizacion
             ) VALUES (?, ?, ?, NOW(), ?, ?, NOW())`,
            [numeroOrden, clienteId, usuarioId, estadoFinal, datos.ped_observacion ?? null]
        );
        const nuevoPedidoId = insertCab.insertId;

        for (const linea of filasDetalle) {
            await conn.query(
                `INSERT INTO pedidos_detalle (ped_id, prod_id, det_cantidad, det_precio, det_subtotal)
                 VALUES (?, ?, ?, ?, ?)`,
                [nuevoPedidoId, linea.prod_id, linea.cantidad, linea.precio, linea.subtotal]
            );
            if (AJUSTAR_STOCK) {
                await conn.query(
                    'UPDATE productos SET prod_stock = prod_stock - ? WHERE prod_id = ?',
                    [linea.cantidad, linea.prod_id]
                );
            }
        }

        await conn.commit();
        const creado = await buscarPedidoCompleto(nuevoPedidoId);
        return res.status(201).json({
            ok: true,
            mensaje: 'Pedido registrado con éxito',
            pedido: creado
        });
    } catch (err) {
        if (conn) await conn.rollback().catch(() => {});
        return manejarFallo(res, err);
    } finally {
        cerrarTx(conn);
    }
};

const actualizarCabeceraPedido = (textoExito) => async (req, res) => {
    try {
        const { id } = req.params;
        const pedidoActual = await buscarPedidoCompleto(id);
        if (!pedidoActual) {
            return res.status(404).json({ ok: false, error: 'No existe un pedido con ese ID' });
        }

        const entrada = req.body ?? {};
        const actualizacion = {};

        if (entrada.cli_id !== undefined) {
            const [cli] = await conmysql.query('SELECT cli_id FROM clientes WHERE cli_id = ?', [entrada.cli_id]);
            if (!cli.length) throw new ExcepcionAPI(400, 'El cliente indicado no existe');
            actualizacion.cli_id = entrada.cli_id;
        }
        if (entrada.ped_estado !== undefined) {
            const nuevoEstado = String(entrada.ped_estado).toUpperCase();
            if (!ESTADOS_VALIDOS.includes(nuevoEstado)) {
                throw new ExcepcionAPI(400, `Estado no permitido. Use: ${ESTADOS_VALIDOS.join(', ')}`);
            }
            actualizacion.ped_estado = nuevoEstado;
        }
        if (entrada.ped_observacion !== undefined) {
            actualizacion.ped_observacion = entrada.ped_observacion;
        }

        const columnas = Object.keys(actualizacion);
        if (!columnas.length) {
            return res.json({
                ok: true,
                mensaje: 'Sin modificaciones aplicadas',
                pedido: pedidoActual
            });
        }

        const asignaciones = columnas.map((col) => `${col} = ?`).join(', ');
        await conmysql.query(
            `UPDATE pedidos SET ${asignaciones}, ped_fecha_actualizacion = NOW() WHERE ped_id = ?`,
            [...columnas.map((col) => actualizacion[col]), id]
        );

        return res.json({
            ok: true,
            mensaje: textoExito,
            pedido: await buscarPedidoCompleto(id)
        });
    } catch (err) {
        return manejarFallo(res, err);
    }
};

export const putPedido = actualizarCabeceraPedido('Pedido actualizado por completo');
export const patchPedido = actualizarCabeceraPedido('Cambios aplicados al pedido');

export const deletePedido = async (req, res) => {
    let conn;
    try {
        conn = await abrirTx();
        await conn.beginTransaction();

        const [encontrado] = await conn.query(
            'SELECT ped_id, ped_estado FROM pedidos WHERE ped_id = ?',
            [req.params.id]
        );
        if (!encontrado.length) throw new ExcepcionAPI(404, 'No existe un pedido con ese ID');

        if (AJUSTAR_STOCK && encontrado[0].ped_estado !== 'ENTREGADO') {
            const [detalles] = await conn.query(
                'SELECT prod_id, det_cantidad FROM pedidos_detalle WHERE ped_id = ?',
                [req.params.id]
            );
            for (const det of detalles) {
                await conn.query(
                    'UPDATE productos SET prod_stock = prod_stock + ? WHERE prod_id = ?',
                    [det.det_cantidad, det.prod_id]
                );
            }
        }

        await conn.query('DELETE FROM pedidos_detalle WHERE ped_id = ?', [req.params.id]);
        await conn.query('DELETE FROM pedidos WHERE ped_id = ?', [req.params.id]);
        await conn.commit();

        return res.json({ ok: true, mensaje: 'Pedido eliminado correctamente' });
    } catch (err) {
        if (conn) await conn.rollback().catch(() => {});
        return manejarFallo(res, err);
    } finally {
        cerrarTx(conn);
    }
};