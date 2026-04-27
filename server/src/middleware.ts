import type { Request, Response, NextFunction } from "express";
import { verifyToken, type JwtClaims } from "./auth";
import type { Role } from "./db";

export type AuthedRequest = Request & { user?: JwtClaims };

export function authRequired(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.header("authorization") ?? "";
  const [kind, token] = header.split(" ");
  if (kind !== "Bearer" || !token) return res.status(401).json({ error: "No autorizado" });
  try {
    req.user = verifyToken(token);
    return next();
  } catch {
    return res.status(401).json({ error: "Token inválido" });
  }
}

export function requireRole(allowed: Role[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const role = req.user?.role;
    if (!role) return res.status(401).json({ error: "No autorizado" });
    if (!allowed.includes(role)) return res.status(403).json({ error: "Sin permisos" });
    return next();
  };
}

