"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authRequired = authRequired;
exports.requireRole = requireRole;
const auth_1 = require("./auth");
function authRequired(req, res, next) {
    const header = req.header("authorization") ?? "";
    const [kind, token] = header.split(" ");
    if (kind !== "Bearer" || !token)
        return res.status(401).json({ error: "No autorizado" });
    try {
        req.user = (0, auth_1.verifyToken)(token);
        return next();
    }
    catch {
        return res.status(401).json({ error: "Token inválido" });
    }
}
function requireRole(allowed) {
    return (req, res, next) => {
        const role = req.user?.role;
        if (!role)
            return res.status(401).json({ error: "No autorizado" });
        if (!allowed.includes(role))
            return res.status(403).json({ error: "Sin permisos" });
        return next();
    };
}
