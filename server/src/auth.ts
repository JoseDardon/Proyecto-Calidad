import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db, type Role, type UserRow } from "./db";

const JWT_SECRET = process.env.JWT_SECRET ?? "dev-secret-change-me";
const TOKEN_TTL = process.env.JWT_TTL ?? "8h";

export const loginBodySchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export type JwtClaims = {
  sub: string;
  username: string;
  role: Role;
};

export function signToken(claims: JwtClaims) {
  return jwt.sign(claims, JWT_SECRET, { expiresIn: TOKEN_TTL });
}

export function verifyToken(token: string) {
  return jwt.verify(token, JWT_SECRET) as JwtClaims & { iat: number; exp: number };
}

export function hashPassword(password: string) {
  return bcrypt.hashSync(password, 10);
}

export function verifyPassword(password: string, hash: string) {
  return bcrypt.compareSync(password, hash);
}

export function findUserByUsername(username: string): UserRow | undefined {
  return db
    .prepare(
      `SELECT id, username, password_hash, role, created_at
       FROM users
       WHERE username = ?`
    )
    .get(username) as UserRow | undefined;
}

/** Código secreto para permitir registro solo al personal del ministerio. Definir en .env como MINISTERIO_REGISTER_CODE */
export const MINISTERIO_REGISTER_CODE =
  process.env.MINISTERIO_REGISTER_CODE ?? "ministerio-salud";

export function validateMinisterioCode(code: string): boolean {
  return code.trim().length > 0 && code === MINISTERIO_REGISTER_CODE;
}

export const registerBodySchema = z.object({
  ministry_code: z.string().min(1, "Código de ministerio requerido"),
  username: z.string().min(2, "Usuario mínimo 2 caracteres").max(64),
  password: z.string().min(6, "Contraseña mínimo 6 caracteres"),
  role: z.enum(["admin", "calidad", "lectura"]).default("lectura"),
});

