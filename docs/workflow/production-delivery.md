# Production delivery standard

วันที่: 2026-10-02, ปรับล่าสุด 2026-12-26. กติกาการ merge และ deploy อยู่ใน [AGENTS.md](../../AGENTS.md) ที่เดียว; ไฟล์นี้บันทึกช่องว่างที่ยังเหลือ และสิ่งที่ต้องทำเมื่อ deploy แล้วผิดปกติ

เทียบ workflow ของ MilerDev กับแนวปฏิบัติที่ใช้กันทั่วไปสำหรับเว็บ production ขนาดทีมเล็ก
(แนวคิดจาก [DORA](https://dora.dev/capabilities/continuous-delivery/): trunk-based development, ชุด test อัตโนมัติ, deploy ที่ย้อนกลับได้, เฝ้าดูหลัง deploy)
ไม่ใช่การรับรองมาตรฐานใด ๆ ตารางด้านล่างแยก **มีแล้ว / บางส่วน / ยังไม่มี** และระบุว่าใครต้องลงมือ

หลักฐานมาจากไฟล์ใน repo (`.github/workflows/deploy-cloudflare.yml`, `production-smoke.yml`, `cloudflare.config.ts`) และผล audit ล่าสุด
ค่าตั้งของ GitHub/Cloudflare ส่วนอื่นที่ไม่ได้อยู่ใน repo จึงทำเครื่องหมาย "ยังไม่ยืนยัน"

## เทียบทีละหัวข้อ

| หัวข้อ | สถานะ | หลักฐาน / ช่องว่าง | ผู้ลงมือ |
| --- | --- | --- | --- |
| Branch สั้น ๆ + PR เล็ก (trunk-based) | มีแล้ว | merge PR ต่อเนื่อง, Conventional Commits | - |
| CI ก่อน merge | มีแล้ว | lint, `tsc`, admin-text, unit, required E2E บน SQLite/D1 จริง, Next.js build + `vinext` Workers build; ด่าน `drizzle-d1/` schema drift | - |
| Required checks | มีแล้ว | branch protection (2026-10-08) บังคับ Lint/Test/Build และ `CI passed`; GitHub นับ job ที่ skipped เป็นผ่าน `CI passed` จึงล้มเมื่อ job ใดไม่ `success` | - |
| คิว merge (merge queue) | ใช้ไม่ได้ตอนนี้ | GitHub merge queue ใช้ได้กับ public repo ที่เป็นของ Organization ([GitHub](https://github.blog/changelog/2023-07-12-pull-request-merge-queue-is-now-generally-available/)) แต่ `ohmiler/milerdev` อยู่ใต้บัญชีส่วนตัว ทางแทน: merge ทีละ PR เมื่อ CI ผ่าน, CI บน `master` หลัง merge และด่าน deploy ตรวจ CI ของ `master` (AGENTS.md หัวข้อ Merging) | พิจารณาย้าย repo ไป Organization เมื่อ PR มากขึ้นหรือ `master` แดงบ่อย |
| ตาข่าย test ของจุดเสี่ยง | มีแล้ว (ต่อเนื่อง) | SQLite/D1 จริง >20 suites (Stripe, PromptPay, ใบรับรอง, ลบ/ถอน enrollment, โครงสร้างบทเรียน, admin grants, D1 batch atomicity), unit/component >320 suites, `route-policy.test.ts` ตรวจสิทธิ์ทุก API route + admin server pages, และ Required E2E ครอบคลุม checkout/reconciliation/ใบรับรอง/a11y | agent + เจ้าของ |
| Migration ปลอดภัย | บางส่วน | `deploy-cloudflare.yml` บังคับ branch `refs/heads/production` + `environment: production`, รัน `npm run build:vinext` **ก่อน** `npx cf d1 migrations apply ... --dir drizzle-d1` แล้วค่อย `npm run deploy:vinext -- --skip-build` ซึ่งใช้ bundle ชุดเดิม ไม่ build ซ้ำ; health check `/api/health`; กติกา expand/contract อยู่ใน AGENTS.md | - |
| รอ CI ผ่านก่อน deploy | มีแล้ว | GitHub Actions `Deploy Production` deploy ไป Cloudflare Workers จาก branch `production` ซึ่ง agent ขยับท้ายรอบงานที่มีการ merge หลังตรวจแล้วว่า CI ของ commit ล่าสุดบน `master` ผ่าน (ADR 0013, ADR 0017, ADR 0026) | - |
| ติดตั้งแบบ lockfile เป๊ะบน production | มีแล้ว | `.github/workflows/deploy-cloudflare.yml` และ `ci.yml` ติดตั้ง dependency ด้วย `npm ci` | - |
| ล็อกเวอร์ชัน runtime | มีแล้ว | `.nvmrc` + `engines.node` = 22 (ใช้ร่วมกันใน CI, `Deploy Production` และ `Production Smoke`) | - |
| Smoke test หลัง deploy | มีแล้ว | `Production Smoke` ทำงานผ่าน `workflow_run` หลัง `Deploy Production` สำเร็จ และมีตารางเวลาทุก 30 นาที แต่ GitHub ไม่รับประกันความตรงเวลาของ cron จึงเป็นตัวเสริม ไม่ใช่ uptime monitor | - |
| ย้อนกลับ (rollback) | บางส่วน | rollback Worker version ใน Cloudflare Dashboard หรือ revert PR ได้ ซึ่งย้อนเฉพาะโค้ด ไม่ย้อน schema/data ใน D1; ขั้นตอนอยู่ในหัวข้อ "เมื่อ deploy แล้วผิดปกติ" ด้านล่าง ยังไม่เคยซ้อม | ซ้อม rollback หนึ่งครั้ง |
| Staging / preview | ยังไม่มี | `previewUrls: false` ใน `cloudflare.config.ts`; ทดสอบบน `workerd` จริงได้หลัง deploy | พิจารณา Cloudflare Workers preview/staging หรือ `workerd` smoke ใน CI |
| Log และ alert | บางส่วน | log redacted และมี label แยก route + เปิด `observability: { enabled: true }` ใน `cloudflare.config.ts`; ยังไม่มี uptime monitor ภายนอก | เจ้าของสมัคร uptime monitor ภายนอกที่ยิง `/api/health` |
| Backup และการกู้คืน | บางส่วน | D1 Time Travel เปิดอยู่เสมอ ย้อนได้ถึงระดับนาทีภายใน 7 วัน (Workers Free) หรือ 30 วัน (Workers Paid) ([Cloudflare](https://developers.cloudflare.com/d1/reference/time-travel/)); 2026-12-26 คัดลอก D1 ทั้งฐานออกมาเป็นไฟล์ SQLite และตรวจ `integrity_check` ผ่าน; ยังไม่เคยซ้อมย้อนฐานจริง และยังไม่มีสำเนานอก Cloudflare ตามรอบเวลา | เจ้าของตัดสินใจเรื่องสำเนาตามรอบเวลา |
| Dependency และช่องโหว่ | บางส่วน | `.github/dependabot.yml` เปิด PR อัปเดต npm และ GitHub Actions เดือนละครั้ง และข้าม Stripe รุ่น minor กับ patch (#304, 2026-11-30); secret scanning และ push protection เปิดแล้ว ส่วน Dependabot alerts และ security updates ยังปิด (อ่านจาก GitHub API 2026-11-16) | เจ้าของเปิด Dependabot alerts และ security updates ใน Settings |
| ป้องกัน branch ที่ deploy | ยังไม่มี | `master` มี branch protection แต่ `production` ไม่มี จึง force-push หรือลบได้ (อ่านจาก GitHub API 2026-11-16) | เจ้าของเปิด protection ของ `production`: ห้าม force-push และห้ามลบ |
| ผู้ตรวจ (review) งานเสี่ยงสูง | บางส่วน | ไม่บังคับ approval; [CODEOWNERS](../../.github/CODEOWNERS) ระบุ path เสี่ยงสูงที่ต้องให้เจ้าของ merge (tier C) | - |
| Secrets | มีแล้ว | Infisical + กฎห้ามอ่าน `.env` | - |
| เลขบัญชีสำรองในหน้าจ่ายเงิน | บางส่วน | `deploy-cloudflare.yml` ส่ง `NEXT_PUBLIC_BANK_NAME`, `NEXT_PUBLIC_BANK_ACCOUNT` และ `NEXT_PUBLIC_BANK_ACCOUNT_NAME` จาก variables ของ GitHub environment `production` เข้าไปตอน build; เป็นค่าสาธารณะ (อยู่ใน JavaScript และ log ของ workflow) และตั้งเป็น Worker secret ไม่ได้ผล; ไม่ตั้งเลย deploy จะเตือน ตั้งไม่ครบสามค่า deploy จะหยุดก่อน build | เจ้าของตั้งค่าทั้งสาม โดยใช้บัญชีเดียวกับที่ SlipOK ตรวจ |

## เมื่อ deploy แล้วผิดปกติ

ขั้นตอนก่อนและระหว่าง deploy อยู่ใน AGENTS.md หัวข้อ Deploying ส่วนนี้คือสิ่งที่ AGENTS.md ไม่ได้ลงรายละเอียด

หลัง deploy: ดู workflow `Deploy Production` (build, D1 migration, deploy), ดูผล `Production Smoke`, และดู Cloudflare Workers observability logs หา label `*_failed` ที่ผิดปกติ ภายในไม่กี่นาทีแรก

ถ้าผิดปกติ: เจ้าของ rollback Worker version ใน Cloudflare Dashboard (ย้อนแค่โค้ด D1 migration ยังอยู่) หรือ revert ใน `master` ผ่าน PR ใหม่แล้ว deploy อีกครั้ง ถ้ามี migration แล้ว **ห้ามคาดว่าย้อนได้** ใช้ migration ถัดไปแก้ไปข้างหน้า ถ้าเกี่ยวกับเงินหรือสิทธิ์เรียน แจ้งผู้ได้รับผลกระทบและตรวจ `payments`/`enrollments` เทียบกัน

ถ้าข้อมูลใน D1 เสียหรือถูกลบ: แก้เฉพาะแถวที่เสียก่อนถ้าทำได้ การย้อนทั้งฐานด้วย `npx cf d1 time-travel restore` **เขียนทับฐานที่ใช้งานอยู่** และทิ้งทุกอย่างที่เขียนหลังเวลาที่เลือก รวมการชำระเงินและการสมัครเรียนใหม่ เจ้าของจึงเป็นคนตัดสินใจและรันเอง โดยจด bookmark ปัจจุบันจาก `npx cf d1 time-travel get-bookmark` ไว้ก่อน เพื่อย้อนกลับได้ถ้าเลือกเวลาผิด Railway ไม่ใช่ทางสำรองแล้ว ([ADR 0027](../adr/0027-keep-data-in-d1-and-leave-railway.md))

## ลำดับที่แนะนำให้เจ้าของลงมือ

1. สมัคร uptime monitor ภายนอกที่ยิง `/api/health`
2. ตัดสินใจเรื่องสำเนา D1 นอก Cloudflare ตามรอบเวลา และซ้อมกู้คืนหนึ่งครั้งบนฐานที่ไม่ใช่ production
3. เปิด Dependabot alerts และ security updates ใน GitHub Settings (secret scanning เปิดแล้ว)
4. เปิด branch protection ของ `production`: ห้าม force-push และห้ามลบ
5. ตัดสินใจ: จะมี staging หรือไม่

ทำแล้ว 2026-10-08: `CI passed` เป็น required check, ปิด "Require branches to be up to date before merging" และเปิด "Automatically delete head branches"

ทำแล้ว 2026-11-17: repo อนุญาตเฉพาะ squash merge (ปิด merge commit และ rebase merge) และปิด auto-merge ให้ตรงกับ AGENTS.md

ทำแล้ว 2026-11-29 ถึง 2026-11-30: CI ทดสอบบน MySQL 9 (#300), `Production Smoke` มีตารางเวลา (#299), Railway ติดตั้งด้วย `npm ci`

ทำแล้ว 2026-12-20: ย้ายไป Cloudflare Workers (`vinext`) + D1 (`drizzle-d1/`), สลับ `build:vinext` ก่อน D1 migration พร้อม `environment: production` และ branch guard ใน `deploy-cloudflare.yml`, และลบ trigger Railway เก่าออกจาก `production-smoke.yml`

ทำแล้ว 2026-12-26: เลิกใช้ Railway (ADR 0027) หลังสำรองฐาน MySQL เดิมและเทียบกับ D1 แล้ว; ลบ environment ของ Railway และ secret `PRODUCTION_DATABASE_URL` ออกจาก GitHub
