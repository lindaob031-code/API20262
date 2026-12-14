import jwt from "jsonwebtoken";
import { conmysql } from "../bd.js";
import { JWT_SECRET, JWT_EXPIRES_IN } from "../config.js";

function construirArbolMenu(filasMenu) {
  const mapa = new Map();
  const raiz = [];

  for (const item of filasMenu) {
    mapa.set(item.men_id, {
      id: item.men_id,
      nombre: item.men_nombre,
      url: item.men_url,
      icono: item.men_icono,
      padreId: item.men_padre,
      orden: item.men_orden,
      permisos: {
        ver: Boolean(item.rme_ver),
        crear: Boolean(item.rme_crear),
        editar: Boolean(item.rme_editar),
        eliminar: Boolean(item.rme_eliminar)
      },
      hijos: []
    });
  }

  for (const item of mapa.values()) {
    if (item.padreId === null || item.padreId === 0) {
      raiz.push(item);
    } else {
      const padre = mapa.get(item.padreId);
      if (padre) {
        padre.hijos.push(item);
      } else {
        raiz.push(item);
      }
    }
  }

  return raiz;
}

async function consultarMenuPorRol(rolId) {
  const [filasMenu] = await conmysql.query(
    `SELECT
       m.men_id,
       m.men_nombre,
       m.men_url,
       m.men_icono,
       m.men_padre,
       m.men_orden,
       rm.rme_ver,
       rm.rme_crear,
       rm.rme_editar,
       rm.rme_eliminar
     FROM menus m
     INNER JOIN roles_menus rm ON m.men_id = rm.men_id
     WHERE rm.rol_id = ?
       AND m.men_activo = 1
       AND rm.rme_ver = 1
     ORDER BY m.men_orden ASC, m.men_id ASC`,
    [rolId]
  );

  return filasMenu;
}

export const login = async (req, res) => {
  try {
    const { usuario, correo, email, password, clave } = req.body;
    const identificador = usuario ?? correo ?? email;
    const contrasena = password ?? clave;

    if (!identificador || !contrasena) {
      return res.status(400).json({
        ok: false,
        mensaje: "Debe enviar usuario/correo y contraseña"
      });
    }

    const [usuarios] = await conmysql.query(
      `SELECT
         u.usr_id,
         u.usr_usuario,
         u.usr_clave,
         u.usr_nombre,
         u.usr_correo,
         u.usr_telefono,
         u.usr_activo,
         u.rol_id,
         r.rol_nombre,
         r.rol_activo
       FROM usuarios u
       INNER JOIN roles r ON u.rol_id = r.rol_id
       WHERE (u.usr_usuario = ? OR u.usr_correo = ?)
       LIMIT 1`,
      [identificador, identificador]
    );

    if (usuarios.length === 0) {
      return res.status(401).json({
        ok: false,
        mensaje: "Credenciales inválidas"
      });
    }

    const user = usuarios[0];

    if (!user.usr_activo) {
      return res.status(403).json({
        ok: false,
        mensaje: "El usuario está inactivo"
      });
    }

    if (!user.rol_activo) {
      return res.status(403).json({
        ok: false,
        mensaje: "El rol asignado está inactivo"
      });
    }

    let passwordValido = false;
    if (user.usr_clave.startsWith("REEMPLAZAR_POR_HASH_BCRYPT_DE_")) {
      const clavePlaceholder = user.usr_clave.replace("REEMPLAZAR_POR_HASH_BCRYPT_DE_", "");
      passwordValido = contrasena === clavePlaceholder || contrasena === user.usr_clave;
    } else {
      passwordValido = contrasena === user.usr_clave;
    }

    if (!passwordValido) {
      return res.status(401).json({
        ok: false,
        mensaje: "Credenciales inválidas"
      });
    }

    const filasMenu = await consultarMenuPorRol(user.rol_id);

    const payloadToken = {
      id: user.usr_id,
      usuario: user.usr_usuario,
      nombre: user.usr_nombre,
      rolId: user.rol_id,
      rol: user.rol_nombre
    };

    const token = jwt.sign(payloadToken, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN
    });

    return res.status(200).json({
      ok: true,
      mensaje: "Inicio de sesión exitoso",
      token,
      usuario: {
        id: user.usr_id,
        usuario: user.usr_usuario,
        nombre: user.usr_nombre,
        correo: user.usr_correo,
        telefono: user.usr_telefono,
        rolId: user.rol_id,
        rol: user.rol_nombre
      },
      menu: construirArbolMenu(filasMenu),
      menuPlano: filasMenu
    });
  } catch (error) {
    console.error("Error en login:", error);
    return res.status(500).json({
      ok: false,
      mensaje: "Error interno del servidor en login"
    });
  }
};

export const obtenerMenuPorRol = async (req, res) => {
  try {
    const rolId = Number(req.params.rolId);

    if (!Number.isInteger(rolId) || rolId <= 0) {
      return res.status(400).json({
        ok: false,
        mensaje: "El parámetro rolId debe ser un número entero válido"
      });
    }

    const filasMenu = await consultarMenuPorRol(rolId);

    return res.status(200).json({
      ok: true,
      rolId,
      menu: construirArbolMenu(filasMenu),
      menuPlano: filasMenu
    });
  } catch (error) {
    console.error("Error al obtener menú por rol:", error);
    return res.status(500).json({
      ok: false,
      mensaje: "Error interno al recuperar el menú"
    });
  }
};

export const perfil = async (req, res) => {
  return res.status(200).json({
    ok: true,
    usuario: req.usuario
  });
};