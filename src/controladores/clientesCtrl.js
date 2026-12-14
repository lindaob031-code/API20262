import { conmysql } from '../bd.js';

// Listado de propiedades permitidas para actualizaciones parciales
const CAMPOS = ['cli_identificacion', 'cli_nombre', 'cli_telefono', 'cli_correo', 'cli_direccion', 'cli_pais', 'cli_ciudad'];

// Parámetros y valores predeterminados para la inserción automática (POST)
const POR_DEFECTO = {
    prefijoNombre: 'Cliente',            
    dominioCorreo: 'upse.edu.ec',        
    pais: 'Ecuador',
    
    ciudades: [
        'La Libertad', 'Salinas', 'Santa Elena', 'Playas', 'Guayaquil',
        'Quito', 'Cuenca', 'Manta', 'Machala', 'Ambato', 'Loja',
        'Riobamba', 'Esmeraldas', 'Ibarra', 'Portoviejo', 'Daule'
    ]
};

// Captura y gestión centralizada de fallos e incidencias
const responderError = (res, error) => {
    console.error(error);
    if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ message: "ya existe un cliente con esos datos" });
    }
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
        return res.status(409).json({ message: "no se puede eliminar: el cliente tiene pedidos asociados" });
    }
    const respuesta = { message: "error en el servidor" };
    if (process.env.NODE_ENV !== 'production') {
        respuesta.detalle = error.sqlMessage || error.message;
    }
    return res.status(500).json(respuesta);
};

// Función interna para localizar un cliente por su clave primaria
const buscarCliente = async (id) => {
    const [result] = await conmysql.query('select * from clientes where cli_id = ?', [id]);
    return result[0] ?? null;
};

// Generador de número de identificación único de 10 dígitos
const generarIdentificacion = async () => {
    for (let i = 0; i < 10; i++) {
        const ident = '06' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
        const [r] = await conmysql.query('select 1 from clientes where cli_identificacion = ? limit 1', [ident]);
        if (r.length === 0) return ident;
    }
    return String(Date.now()).slice(-10);
};

// Generación de número telefónico móvil aleatorio
const generarTelefono = () => '09' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

const aleatorio = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

// Generador de dirección única orientada a avenidas y calles
const generarDireccion = async () => {
    for (let i = 0; i < 20; i++) {
        const direccion = `Av ${aleatorio(1, 40)} y calle ${aleatorio(1, 80)}`;
        const [r] = await conmysql.query('select 1 from clientes where cli_direccion = ? limit 1', [direccion]);
        if (r.length === 0) return direccion;
    }
    return `Av ${aleatorio(41, 99)} y calle ${aleatorio(81, 199)}`;
};

// Selección aleatoria de una ciudad evitando repetir la del registro previo
const elegirCiudad = async () => {
    const [ultimo] = await conmysql.query('select cli_ciudad from clientes order by cli_id desc limit 1');
    const anterior = ultimo[0]?.cli_ciudad?.trim();
    const opciones = POR_DEFECTO.ciudades.filter(c => c !== anterior);
    return opciones[aleatorio(0, opciones.length - 1)];
};

// Listar la totalidad de clientes registrados
export const getClientes = async (req, res) => {
    try {
        const [result] = await conmysql.query('select * from clientes');
        res.json({
            total: result.length,
            data: result
        });
    } catch (error) {
        return responderError(res, error);
    }
};

// Buscar un cliente individual por medio de su ID
export const getClientexId = async (req, res) => {
    try {
        const cliente = await buscarCliente(req.params.id);
        if (!cliente) {
            return res.status(404).json({ message: "cliente no encontrado" });
        }
        res.json(cliente);
    } catch (error) {
        return responderError(res, error);
    }
};

// Insertar un cliente (POST)
export const postCliente = async (req, res) => {
    try {
        const body = req.body ?? {};

        const cli_identificacion = body.cli_identificacion || await generarIdentificacion();
        const cli_nombre = body.cli_nombre || `${POR_DEFECTO.prefijoNombre} ${cli_identificacion.slice(-4)}`;
        const cli_telefono = body.cli_telefono ?? generarTelefono();
        const cli_correo = body.cli_correo ?? `cliente${cli_identificacion}@${POR_DEFECTO.dominioCorreo}`;
        const cli_direccion = body.cli_direccion ?? await generarDireccion();
        const cli_pais = body.cli_pais ?? POR_DEFECTO.pais;
        const cli_ciudad = body.cli_ciudad ?? await elegirCiudad();

        const [result] = await conmysql.query(
            `insert into clientes (cli_identificacion, cli_nombre, cli_telefono, cli_correo, cli_direccion, cli_pais, cli_ciudad)
             values (?, ?, ?, ?, ?, ?, ?)`,
            [cli_identificacion, cli_nombre, cli_telefono, cli_correo, cli_direccion, cli_pais, cli_ciudad]
        );
        res.status(201).json({
            message: "cliente creado correctamente",
            cliente: {
                cli_id: result.insertId,
                cli_identificacion,
                cli_nombre,
                cli_telefono,
                cli_correo,
                cli_direccion,
                cli_pais,
                cli_ciudad
            }
        });
    } catch (error) {
        return responderError(res, error);
    }
};

// modificar un cliente  (PUT)
export const putCliente = async (req, res) => {
    try {
        const { id } = req.params;
        const actual = await buscarCliente(id);
        if (!actual) {
            return res.status(404).json({ message: "cliente no encontrado" });
        }

        const body = req.body ?? {};
        const cli_identificacion = body.cli_identificacion ?? actual.cli_identificacion;
        const cli_nombre = body.cli_nombre ?? actual.cli_nombre;
        const cli_telefono = body.cli_telefono ?? actual.cli_telefono;
        const cli_correo = body.cli_correo ?? actual.cli_correo;
        const cli_direccion = body.cli_direccion ?? actual.cli_direccion;
        const cli_pais = body.cli_pais ?? actual.cli_pais;
        const cli_ciudad = body.cli_ciudad ?? actual.cli_ciudad;

        await conmysql.query(
            `update clientes set cli_identificacion = ?, cli_nombre = ?, cli_telefono = ?, cli_correo = ?,
             cli_direccion = ?, cli_pais = ?, cli_ciudad = ? where cli_id = ?`,
            [cli_identificacion, cli_nombre, cli_telefono, cli_correo, cli_direccion, cli_pais, cli_ciudad, id]
        );
        res.json({
            message: "cliente actualizado correctamente",
            cliente: await buscarCliente(id)
        });
    } catch (error) {
        return responderError(res, error);
    }
};

// modificar un cliente (PATCH)
export const patchCliente = async (req, res) => {
    try {
        const { id } = req.params;
        const actual = await buscarCliente(id);
        if (!actual) {
            return res.status(404).json({ message: "cliente no encontrado" });
        }

        const body = req.body ?? {};
        const campos = Object.keys(body).filter(c => CAMPOS.includes(c));
        if (campos.length === 0) {
            return res.json({
                message: "no se enviaron cambios, el cliente queda igual",
                cliente: actual
            });
        }

        const set = campos.map(c => `${c} = ?`).join(', ');
        const valores = campos.map(c => body[c]);
        await conmysql.query(
            `update clientes set ${set} where cli_id = ?`,
            [...valores, id]
        );
        res.json({
            message: "cliente actualizado parcialmente",
            cliente: await buscarCliente(id)
        });
    } catch (error) {
        return responderError(res, error);
    }
};

// eliminar un cliente (DELETE)
export const deleteCliente = async (req, res) => {
    try {
        const [result] = await conmysql.query('delete from clientes where cli_id = ?', [req.params.id]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: "cliente no encontrado" });
        }
        res.json({ message: "cliente eliminado correctamente" });
    } catch (error) {
        return responderError(res, error);
    }
};