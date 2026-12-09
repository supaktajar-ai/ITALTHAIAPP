# ระบบแจ้งซ่อมและ PM (Vite + Supabase + Vercel)

## 1) Supabase
1. สร้างโปรเจกต์ที่ supabase.com (เลือก region Singapore)
2. SQL Editor > วางเนื้อหา `supabase/schema.sql` แล้วกด Run
3. Project Settings > API > จดค่า Project URL และ anon public key
4. Authentication > Providers เปิด Email (ถ้าต้องการให้ทดลองเร็ว ปิด "Confirm email" ชั่วคราวได้)

## 2) รันในเครื่อง
```
cp .env.example .env     # ใส่ค่า URL และ anon key
npm install
npm run dev
```
สมัครใช้งานผ่านหน้าเว็บ 1 บัญชี แล้วกลับไปรัน SQL ท้ายไฟล์ schema.sql
(บรรทัด update profiles ... 'admin') เพื่อตั้งตัวเองเป็นแอดมิน จากนั้นล็อกอินใหม่

บทบาท: user = แจ้งเรื่องและดูเรื่องของตัวเอง, tech/admin = ดูทุกเรื่อง เปลี่ยนสถานะ และจัดการแผน PM

## 3) ขึ้น GitHub และ Vercel
1. `git init && git add . && git commit -m "init"` แล้ว push ขึ้น GitHub
2. vercel.com > Add New Project > เลือก repo (ตรวจจับ Vite อัตโนมัติ)
3. Environment Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
4. Deploy

## 4) เชื่อม Supabase กับ URL ของ Vercel
Authentication > URL Configuration: ใส่ URL ของ Vercel ใน Site URL และ Redirect URLs

หมายเหตุ: ใช้เฉพาะ anon key ในหน้าเว็บ ห้ามใส่ service_role key
