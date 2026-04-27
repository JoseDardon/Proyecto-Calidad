"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerBodySchema = exports.MINISTERIO_REGISTER_CODE = exports.loginBodySchema = void 0;
exports.signToken = signToken;
exports.verifyToken = verifyToken;
exports.hashPassword = hashPassword;
exports.verifyPassword = verifyPassword;
exports.findUserByUsername = findUserByUsername;
exports.validateMinisterioCode = validateMinisterioCode;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const zod_1 = require("zod");
const db_1 = require("./db");
const JWT_SECRET = process.env.JWT_SECRET ?? "dev-secret-change-me";
const TOKEN_TTL = process.env.JWT_TTL ?? "8h";
exports.loginBodySchema = zod_1.z.object({
    username: zod_1.z.string().min(1),
    password: zod_1.z.string().min(1),
});
function signToken(claims) {
    return jsonwebtoken_1.default.sign(claims, JWT_SECRET, { expiresIn: TOKEN_TTL });
}
function verifyToken(token) {
    return jsonwebtoken_1.default.verify(token, JWT_SECRET);
}
function hashPassword(password) {
    return bcryptjs_1.default.hashSync(password, 10);
}
function verifyPassword(password, hash) {
    return bcryptjs_1.default.compareSync(password, hash);
}
function findUserByUsername(username) {
    return db_1.db
        .prepare(`SELECT id, username, password_hash, role, created_at
       FROM users
       WHERE username = ?`)
        .get(username);
}
/** Código secreto para permitir registro solo al personal del ministerio. Definir en .env como MINISTERIO_REGISTER_CODE */
exports.MINISTERIO_REGISTER_CODE = process.env.MINISTERIO_REGISTER_CODE ?? "ministerio-salud";
function validateMinisterioCode(code) {
    return code.trim().length > 0 && code === exports.MINISTERIO_REGISTER_CODE;
}
exports.registerBodySchema = zod_1.z.object({
    ministry_code: zod_1.z.string().min(1, "Código de ministerio requerido"),
    username: zod_1.z.string().min(2, "Usuario mínimo 2 caracteres").max(64),
    password: zod_1.z.string().min(6, "Contraseña mínimo 6 caracteres"),
    role: zod_1.z.enum(["admin", "calidad", "lectura"]).default("lectura"),
});
