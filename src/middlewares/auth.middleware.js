import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../config.js";

export const verificarToken = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        ok: false,
        mensaje: "Token no proporcionado o formato inválido (use Bearer <token>)"
      });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, JWT_SECRET);

    // Guardamos los datos del usuario autenticado 
    req.usuario = decoded;
    return next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        ok: false,
        mensaje: "El token ha expirado"
      });
    }
    return res.status(401).json({
      ok: false,
      mensaje: "Token inválido"
    });
  }
};