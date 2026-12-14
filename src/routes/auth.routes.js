import { Router } from "express";
import { login, obtenerMenuPorRol, perfil } from "../controladores/authCtrl.js";
import { verificarToken } from "../middlewares/auth.middleware.js";

const router = Router();

router.post("/login", login);
router.get("/menu/:rolId", verificarToken, obtenerMenuPorRol);
router.get("/perfil", verificarToken, perfil);

export default router;