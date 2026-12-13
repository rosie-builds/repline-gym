# RepLine Gym

نظام استقبال وإدارة جيم يعمل بدون إنترنت، بواجهة عربية من اليمين لليسار وواجهة إنجليزية. مبني بـ Electron وSQLite. الأسعار والإيصالات بالجنيه المصري، والأرقام تظهر بالشكل `123` في اللغتين.

An offline, single-desk gym management app for Windows x64. Runs entirely on your computer once installed.

![English overview with demo membership, revenue and attendance metrics](docs/screenshots/01-overview-en.png)

## التشغيل لأول مرة · First run

- افتح التطبيق على **البيانات التجريبية** لتجربة النظام. فيه 28 عضوًا و3 مدربين وبيانات حضور لـ30 يومًا.
- لبدء الشغل الفعلي، اضغط **بيانات تجريبية** أسفل القائمة، ثم **فتح مساحة العمل الفعلية**. التطبيق يعيد التشغيل على قاعدة منفصلة وفارغة؛ بيانات التجربة لا تختلط ببيانات الجيم.
- اضغط **العربية / English** أعلى الشاشة لتغيير اللغة. الاختيار يُحفظ بعد الإغلاق.

First launch defaults to the demo workspace. Switch to the separate live workspace before entering real data, and add trainers and plans there. Both workspaces save independently.

## Features

| Area | What you can do |
| --- | --- |
| Members | Add or edit a profile, upload a photo, assign a trainer, search by name, phone or code, view the member's history and print their QR card. |
| Subscriptions | Create fixed-price plans, sell a plan, renew after the last paid term, freeze for up to 90 days, or resume early. The dashboard flags unrenewed memberships with an end date in the next 7 days. Access ends at the start of the shown end date. |
| Trainers and classes | Add or edit trainers, record weekly schedule notes, see assigned members, schedule classes with a capacity, book or cancel a spot, and open the class roster. |
| Attendance | Check in from a member search, from a QR image, or using a scanner/camera. Only an active member can check in, once per calendar day. Look up attendance by date. |
| Payments | Log cash, card or transfer payments already collected. Sales create their own receipts. Open a receipt, print it or save it as PDF. Values are stored as SQLite integer piastres. |
| Dashboard | See active members, expiring memberships, collected revenue this month, today's check-ins and the last seven days of visits. |

## Windows release from the source ZIP

1. Extract this ZIP into the root of your own GitHub repository. Include hidden files such as `.github/workflows/windows.yml` and `.gitignore`. Do not commit `node_modules`, `dist` or `build`.
2. Push the source, create tag `v1.0.0` (matches `package.json`), then push the tag. The repository must allow GitHub Actions workflows with release write access.
3. Open the workflow run under **Actions**. When it succeeds, open **Releases → v1.0.0**. The release contains `RepLine-Gym-1.0.0-Setup-x64.exe` and `RepLine-Gym-1.0.0-Portable-x64.exe`. The installer is for normal use. The portable EXE runs without installing, but its database still lives in the user's local app data, not beside the EXE.

The workflow uses a native Windows runner, `npm ci`, tests, and `electron-builder --publish never`. It uploads both EXEs as run artifacts, then creates or updates the tagged release with the workflow's `GITHUB_TOKEN`. A branch run launched manually builds only run artifacts. New versions should update `package.json` and `package-lock.json` and use a matching new tag.

**The Windows builds are unsigned; SmartScreen may warn.** No repository was changed for this delivery, and no tagged workflow or Windows installation was run here.

## Run and test locally

Node.js 22+ and npm:

```sh
npm ci
npm start
npm test
```

On a desktop, `npm run test:desktop` launches Electron with Playwright and uses a temporary SQLite directory, not your actual database. On Linux with no display, run `xvfb-run -a npm run test:desktop`. For local packaging on Windows, run `npm run build:win`.

## Verified screenshots

Screenshots are from the running Electron application on Linux, using fictional data. The [desktop test](tests/desktop.cjs) adds a member with a photo, sells and renews plans, freezes and resumes, checks in by search and by a generated QR image, records a payment, renders its PDF, edits a trainer schedule, books and cancels a class seat, and reopens both databases to check persistence and isolation. It confirmed the expiry warning disappeared after renewal.

- [English dashboard before the test changes](docs/screenshots/01-overview-en.png)
- [Arabic RTL dashboard after the transactions](docs/screenshots/02-overview-ar.png)
- [Frozen membership with profile photo and two terms](docs/screenshots/03-membership-freeze.png)
- [Attendance with a search check-in and a QR check-in](docs/screenshots/04-check-in.png)
- [EGP 123.47 receipt after PDF export](docs/screenshots/05-payment-receipt.png)
- [Class capacity and rosters](docs/screenshots/06-classes.png)

## Data and limits

SQLite files are `repline.sqlite` for live records and `repline-demo.sqlite` for demo records in the Electron user-data folder. On Windows this is normally under `%APPDATA%\RepLine Gym` or `%APPDATA%\repline-gym`, depending on the app launcher. Fully close the app before taking a copy of the database files. Member photos are stored in SQLite. Keep OS access to the computer and its backups private; the database is not encrypted by the application.

This version is for one front desk on one computer. It does not sync between computers, process card payments, send expiry notifications by SMS or email, or generate accounting or tax invoices. Trainer schedules are notes, not a conflict checker. The PDF was verified; a physical printer, camera and USB scanner were not tested.
