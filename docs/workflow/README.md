# AI development workflow

กติกาการทำงานทั้งหมดอยู่ใน [AGENTS.md](../../AGENTS.md) ที่เดียว: การแตก branch, PR, ระดับการ merge, การ deploy และสิ่งที่ห้ามทำ
ไฟล์นี้ไม่เขียนกติกาเหล่านั้นซ้ำ มีเพียงสองเรื่องที่ AGENTS.md ไม่ได้ลงรายละเอียด: ต้องตรวจอะไรก่อนส่งงานแต่ละแบบ และ CI ตรวจอะไร
ช่องว่างที่ยังเหลือของระบบส่งมอบอยู่ใน [production-delivery.md](production-delivery.md)

## Verification scope

| การเปลี่ยนแปลง | การตรวจที่เหมาะสมก่อนส่งงาน |
| --- | --- |
| เอกสารเท่านั้น | ตรวจเนื้อหา ลิงก์ UTF-8 และ diff; ไม่ต้องรัน test suite/build ในเครื่อง |
| CI/configuration | ตรวจ syntax และ job/step ที่แก้ รันคำสั่งที่เพิ่ม และดู CI ของ PR |
| Application code (tier B) | affected tests, lint และ `tsc` ก่อนเปิด PR; CI รัน build และ `Required E2E` ให้ ถ้าแก้ required journeys หรือ fixtures ให้รัน `npm run test:e2e:local` ด้วย |
| Application code (tier C) | เหมือน tier B และรัน `npm run test:e2e:local` ก่อนเปิด PR |
| ข้อความแอดมินภาษาไทย | `npm run check:admin-text` เพิ่มจากการตรวจที่เกี่ยวข้อง |
| Auth/payment/enrollment/certificate/data | ตรวจ authorization, validation, replay/idempotency และ recovery บน SQLite/D1 จริง (`.data/milerdev_e2e.sqlite`) และ mock providers; รายงานส่วนที่ยังไม่ทดสอบ |

ก่อนส่งมอบรัน `git diff --check` และ `git status --short` เสมอ
ภาพก่อนและหลังของงานที่ผู้ใช้มองเห็น ถ่ายที่จอมือถือ 390px และเดสก์ท็อป 1440px

`npm run test:e2e:local` รันงาน `Required E2E` ของ CI ในเครื่อง: ล้างไฟล์ `.data/milerdev_e2e.sqlite` (ไฟล์นี้มีไว้ทดสอบอย่างเดียว) รัน migrations จาก `drizzle-d1/` สร้าง fixtures แล้วรัน integration tests บน SQLite/D1 และ required browser journeys
ใช้ค่า secret ชั่วคราวทั้งหมด ไม่ยอมทำงานกับฐานอื่น และเซิร์ฟเวอร์ทดสอบบล็อกการเรียกออกนอกเครื่อง ([server-network-guard.mjs](../../e2e/required/server-network-guard.mjs))

การเลือกชุดตรวจในเครื่องไม่เปลี่ยน CI: ทุก PR ที่เข้า `master` รันทุก job ส่วน PR ที่แก้เฉพาะ `docs/` หรือไฟล์ `.md` ที่ root นั้น `Required E2E` ข้ามขั้น SQLite/D1 และ browser แต่ยังรายงานผ่าน (ดู [docs-only-scope.mjs](../../scripts/ci/docs-only-scope.mjs))

## CI gates

ตาม [ci.yml](../../.github/workflows/ci.yml) สี่ job แรกรันพร้อมกัน แล้ว `CI passed` สรุปผล
เวลาที่รอจึงเท่ากับ job ที่นานที่สุด (`Required E2E`) ไม่ใช่ผลรวม

| Job | สิ่งที่ตรวจ |
| --- | --- |
| Lint & Type Check | admin-text scan, ESLint, `tsc`, และ `schema.ts` ตรงกับ `drizzle-d1/` |
| Test | Vitest unit/component suite |
| Required E2E | SQLite/D1 แยก (`.data/milerdev_e2e.sqlite`), migrations จาก `drizzle-d1/`, fixtures, integration tests บน SQLite/D1 จริง และ required browser journeys; PR ที่แก้เฉพาะเอกสารข้ามขั้นเหล่านี้ |
| Build | Next.js production build และ Cloudflare Workers (`vinext`) bundle build |
| CI passed | ด่านรวม: รอทุก job ข้างต้น และล้มถ้า job ใดไม่ `success` รวมถึงถูก skipped หรือถูกยกเลิก |

Build และ Required E2E เก็บ `.next/cache` ไว้ใน GitHub cache เพื่อให้ Turbopack เริ่ม build จากงานรอบก่อน

GitHub นับ job ที่ถูก skipped เป็นผ่าน แม้เป็น required check ([GitHub Docs](https://docs.github.com/en/actions/writing-workflows/choosing-when-your-workflow-runs/using-conditions-to-control-job-execution))
`CI passed` จึงรันแม้ job อื่นล้ม (`if: ${{ !cancelled() }}`) และแปลงผลที่ไม่ใช่ `success` เป็นล้ม

branch protection (อ่านล่าสุด 2026-10-08) บังคับ `Lint & Type Check`, `Test`, `Build` และ `CI passed` ไม่บังคับให้ branch ทันกับ `master` และไม่บังคับ approval
`CI passed` ทำให้ `Required E2E` ถูกบังคับด้วยเครื่อง ก่อน merge ยังยืนยันว่าทุก job **สำเร็จจริง** ไม่ใช่ถูก skipped

หลัง deploy สำเร็จ `Production Smoke` ([production-smoke.yml](../../.github/workflows/production-smoke.yml)) ตรวจหน้าเว็บจริง
ผลผ่านไม่ยืนยันการทำงานของ email, Google หรือ payment providers
