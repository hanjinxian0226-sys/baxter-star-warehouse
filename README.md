# Baxter Star Warehouse - Deployable Starter

## Structure
- backend: Node + Express + MySQL + JWT auth
- frontend: React + Vite admin starter
- database: SQL schema

## Local run
### Backend
cd backend
cp .env.example .env
npm install
npm run dev

### Frontend
cd frontend
cp .env.example .env
npm install
npm run dev

## Default admin
Create a bcrypt hash for 123456 and insert admin manually:
node -e "console.log(require('bcryptjs').hashSync('123456', 10))"

Then run SQL in database/schema.sql and insert admin:
INSERT INTO users (username, password_hash, full_name, phone, role_code, is_active)
VALUES ('admin', 'PUT_HASH_HERE', 'System Admin', '7867718888', 'admin', 1);

## Render
### Backend
- Root Directory: backend
- Build Command: npm install && npm run build
- Start Command: npm start

### Frontend
- Root Directory: frontend
- Build Command: npm install && npm run build
- Start Command: npm run preview
- Environment variable: VITE_API_BASE_URL=https://api.baxterstar.com
