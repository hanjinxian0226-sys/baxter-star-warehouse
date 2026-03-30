import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";

const app = express();
app.use(cors({
  origin: (process.env.CORS_ORIGIN || "http://localhost:5173").split(",").map((s) => s.trim()),
  credentials: true,
}));
app.use(express.json());

const PORT = Number(process.env.PORT || 3001);
const JWT_SECRET = process.env.JWT_SECRET || "replace-this-in-production";

const pool = mysql.createPool({
  host: process.env.DB_HOST || "127.0.0.1",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "123456",
  database: process.env.DB_NAME || "baxter_star_warehouse",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

type RoleCode = "admin" | "warehouse" | "sales" | "finance";

type JwtPayload = {
  id: number;
  username: string;
  role: RoleCode;
};

type AuthRequest = Request & {
  user?: JwtPayload;
};

function signToken(payload: JwtPayload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

function auth(requiredRoles: RoleCode[] = []) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({ message: "未登录" });
    }

    try {
      const token = authHeader.slice(7);
      const decoded = jwt.verify(token, JWT_SECRET) as JwtPayload;
      req.user = decoded;

      if (requiredRoles.length > 0 && !requiredRoles.includes(decoded.role)) {
        return res.status(403).json({ message: "无权限" });
      }

      return next();
    } catch {
      return res.status(401).json({ message: "Token 无效或已过期" });
    }
  };
}

async function writeAuditLog(operatorId: number | null, action: string, target: string, result: string) {
  await pool.query(
    `INSERT INTO audit_logs (operator_id, action, target, result)
     VALUES (?, ?, ?, ?)`,
    [operatorId, action, target, result]
  );
}

app.get("/api/health", async (_req, res) => {
  await pool.query("SELECT 1");
  res.json({ ok: true, service: "baxter-star-auth-api" });
});

app.post("/api/auth/login", async (req: Request, res: Response) => {
  const { username, password } = req.body as { username?: string; password?: string };

  if (!username || !password) {
    return res.status(400).json({ message: "请输入用户名和密码" });
  }

  const [rows] = await pool.query<any[]>(
    `SELECT id, username, password_hash, full_name, role_code, is_active
     FROM users
     WHERE username = ?
     LIMIT 1`,
    [username]
  );

  if (!rows.length) {
    await writeAuditLog(null, "登录系统", username, "失败");
    return res.status(401).json({ message: "用户名或密码错误" });
  }

  const user = rows[0];
  if (!user.is_active) {
    await writeAuditLog(user.id, "登录系统", username, "失败-账号停用");
    return res.status(403).json({ message: "账号已停用" });
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    await writeAuditLog(user.id, "登录系统", username, "失败-密码错误");
    return res.status(401).json({ message: "用户名或密码错误" });
  }

  await pool.query(`UPDATE users SET last_login_at = NOW() WHERE id = ?`, [user.id]);
  await writeAuditLog(user.id, "登录系统", username, "成功");

  const token = signToken({ id: user.id, username: user.username, role: user.role_code });

  return res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      fullName: user.full_name,
      role: user.role_code,
    },
  });
});

app.get("/api/auth/me", auth(), async (req: AuthRequest, res: Response) => {
  const [rows] = await pool.query<any[]>(
    `SELECT id, username, full_name, phone, role_code, is_active, last_login_at
     FROM users
     WHERE id = ?
     LIMIT 1`,
    [req.user!.id]
  );

  if (!rows.length) {
    return res.status(404).json({ message: "用户不存在" });
  }

  const user = rows[0];
  return res.json({
    id: user.id,
    username: user.username,
    fullName: user.full_name,
    phone: user.phone,
    role: user.role_code,
    isActive: !!user.is_active,
    lastLoginAt: user.last_login_at,
  });
});

app.get("/api/users", auth(["admin"]), async (_req: AuthRequest, res: Response) => {
  const [rows] = await pool.query<any[]>(
    `SELECT id, username, full_name, phone, role_code, is_active, last_login_at, created_at
     FROM users
     ORDER BY id DESC`
  );

  return res.json(rows.map((u) => ({
    id: u.id,
    username: u.username,
    fullName: u.full_name,
    phone: u.phone,
    role: u.role_code,
    isActive: !!u.is_active,
    lastLoginAt: u.last_login_at,
    createdAt: u.created_at,
  })));
});

app.post("/api/users", auth(["admin"]), async (req: AuthRequest, res: Response) => {
  const { username, password, fullName, phone, role } = req.body as {
    username?: string;
    password?: string;
    fullName?: string;
    phone?: string;
    role?: RoleCode;
  };

  if (!username || !password || !fullName || !role) {
    return res.status(400).json({ message: "username、password、fullName、role 必填" });
  }

  const [exists] = await pool.query<any[]>(`SELECT id FROM users WHERE username = ? LIMIT 1`, [username]);
  if (exists.length) {
    return res.status(409).json({ message: "账号已存在" });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const [result]: any = await pool.query(
    `INSERT INTO users (username, password_hash, full_name, phone, role_code, is_active)
     VALUES (?, ?, ?, ?, ?, 1)`,
    [username, passwordHash, fullName, phone || null, role]
  );

  await writeAuditLog(req.user!.id, "新增用户", username, "成功");

  return res.status(201).json({
    id: result.insertId,
    username,
    fullName,
    phone: phone || null,
    role,
    isActive: true,
  });
});

app.patch("/api/users/:id/status", auth(["admin"]), async (req: AuthRequest, res: Response) => {
  const userId = Number(req.params.id);
  const { isActive } = req.body as { isActive?: boolean };

  if (typeof isActive !== "boolean") {
    return res.status(400).json({ message: "isActive 必须是布尔值" });
  }

  await pool.query(`UPDATE users SET is_active = ? WHERE id = ?`, [isActive ? 1 : 0, userId]);
  await writeAuditLog(req.user!.id, isActive ? "启用账号" : "停用账号", String(userId), "成功");
  return res.json({ success: true });
});

app.patch("/api/users/:id/role", auth(["admin"]), async (req: AuthRequest, res: Response) => {
  const userId = Number(req.params.id);
  const { role } = req.body as { role?: RoleCode };

  if (!role) {
    return res.status(400).json({ message: "role 必填" });
  }

  await pool.query(`UPDATE users SET role_code = ? WHERE id = ?`, [role, userId]);
  await writeAuditLog(req.user!.id, "修改角色", `${userId} -> ${role}`, "成功");
  return res.json({ success: true });
});

app.post("/api/users/:id/reset-password", auth(["admin"]), async (req: AuthRequest, res: Response) => {
  const userId = Number(req.params.id);
  const { newPassword } = req.body as { newPassword?: string };
  const finalPassword = newPassword || "123456";
  const passwordHash = await bcrypt.hash(finalPassword, 10);

  await pool.query(`UPDATE users SET password_hash = ? WHERE id = ?`, [passwordHash, userId]);
  await writeAuditLog(req.user!.id, "重置密码", String(userId), "成功");
  return res.json({ success: true, newPassword: finalPassword });
});

app.post("/api/auth/change-password", auth(), async (req: AuthRequest, res: Response) => {
  const { oldPassword, newPassword } = req.body as { oldPassword?: string; newPassword?: string };

  if (!oldPassword || !newPassword) {
    return res.status(400).json({ message: "oldPassword 和 newPassword 必填" });
  }

  const [rows] = await pool.query<any[]>(`SELECT id, username, password_hash FROM users WHERE id = ? LIMIT 1`, [req.user!.id]);
  if (!rows.length) {
    return res.status(404).json({ message: "用户不存在" });
  }

  const user = rows[0];
  const ok = await bcrypt.compare(oldPassword, user.password_hash);
  if (!ok) {
    return res.status(400).json({ message: "旧密码错误" });
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await pool.query(`UPDATE users SET password_hash = ? WHERE id = ?`, [passwordHash, user.id]);
  await writeAuditLog(user.id, "修改密码", user.username, "成功");

  return res.json({ success: true });
});

app.get("/api/audit-logs", auth(["admin", "finance", "warehouse"]), async (_req: AuthRequest, res: Response) => {
  const [rows] = await pool.query<any[]>(
    `SELECT l.id, l.action, l.target, l.result, l.created_at,
            u.full_name AS operator_name, u.username AS operator_username
     FROM audit_logs l
     LEFT JOIN users u ON l.operator_id = u.id
     ORDER BY l.id DESC
     LIMIT 200`
  );

  return res.json(rows.map((row) => ({
    id: row.id,
    operator: row.operator_name || row.operator_username || "System",
    action: row.action,
    target: row.target,
    result: row.result,
    time: row.created_at,
  })));
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  return res.status(500).json({ message: "服务器错误" });
});
app.get("/", (req, res) => {
  res.send("Baxter API is running 🚀");
});
app.get("/test", (req, res) => {
  res.json({
    message: "API working",
    status: "success"
  });
});
app.listen(PORT, () => {
  console.log(`Auth server running...`);
});
app.get("/test", (req, res) => {
  res.json({
    message: "API working",
    time: new Date()
  });
});
app.get("/products", (req, res) => {
  res.json([
    { name: "iPhone 17", storage: "256GB", color: "Black", stock: 17 },
    { name: "iPhone 17 Pro", storage: "256GB", color: "Silver", stock: 5 }
  ]);
});
