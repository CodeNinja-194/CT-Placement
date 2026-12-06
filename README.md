# College Placement Management System

Three portals in one app:

| Portal | Who | Access |
| --- | --- | --- |
| **TPO Office** (32 pages) | TPO Head, Placement Officer, Placement Executive, TPO Placement Coordinator, System Administrator | Full control. A TPO Head can restrict other staff to specific modules and actions. |
| **Leadership** (12 pages) | Principal, Dean, Management, HOD, Department Placement Coordinator | **Read-only, enforced by the server.** HOD and department coordinator accounts see only their own department. Only published results are shown. |
| **Student** (12 pages) | Students | Own data only. Students can register, withdraw, accept or decline offers, and request attendance corrections. |

Stack: **React 18 + Vite + Ant Design** · **Node.js + Express** · **MongoDB + Mongoose**.

---

## 1. Run it

You need **Node.js 18+** and **MongoDB 6+**, running locally or on MongoDB Atlas.

```bash
npm run install:all          # installs server + client
cp server/.env.example server/.env   # set MONGO_URI and JWT_SECRET
npm run seed                 # demo college: 120 students, 8 companies, 6 drives at different stages
npm run dev                  # API on :5001, web app on http://localhost:5173
```

**Production** (one process serves both the API and the built app):

```bash
npm run build && NODE_ENV=production npm start   # http://localhost:5001
```

### Demo logins

Every account uses the password `Admin@123`. The login page also has one-click demo buttons.

| Username | Role |
| --- | --- |
| `tpo` | TPO Head (full control) |
| `officer`, `sysadmin` | Placement Officer, System Administrator |
| `executive` | Placement Executive. Restricted to attendance only, to show module permissions. |
| `principal`, `dean`, `management` | Leadership, whole college |
| `hod.cse`, `hod.ece`, `coord.cse` | Leadership, own department only |
| `student` | Demo student |
| any roll number, e.g. `27CSE003` | That student. The password is the roll number, and they must change it at first sign-in. |

> `npm run seed` **erases the database** and rebuilds the demo data. Do not run it on live data.

---

## 2. The core workflow

1. **Create the drive.** The 8-step wizard covers Basic, Job & Package, Schedule, Eligibility (with a live count of eligible students), JD, Registration, Rounds and Instructions. Every Next saves a draft.
2. **Publish.** The eligible list is generated and every eligible student is notified on the portal, by email and on WhatsApp.
3. **Students register** with their chosen resume. A copy of that resume is frozen with the application. Registration opens and closes automatically on the configured dates.
4. **Close registration.** The Round 1 candidate list is filled automatically.
5. **Room allocation.** Students are seated automatically and checked for capacity, room clashes and student clashes. Then lock and publish: each student is told their room and seat.
6. **Attendance.** Mark it by tap, by QR scan (each student has a QR pass on their portal), by roll number or by Excel import. Then lock it.
7. **Result entry.** Type scores (Enter jumps to the next student) or upload Excel. Qualified / not qualified is set from the cutoff.
8. **Publish results.** This is the core automation. Qualified students move to the next round's candidate list, everyone is notified, and dashboards update. On the final round, selections are created automatically.
9. **Final selection.** Finalize the selected students and create their offers (one at a time or all at once), then release them.
10. **Student accepts or declines** on the portal. A placement record is created automatically.
11. **Joining confirmation.** Analytics count a student as placed on *Offer Accepted* or on *Joined*, depending on Settings.

The drive page shows a step tracker with a **Next action** button, so the TPO always knows what comes next.

---

## 3. Security rules (all enforced on the server)

- **Leadership is read-only.** `enforceAdminReadOnly` rejects every non-GET request from a leadership account with HTTP 403, whatever the URL.
- **Department scope.** HOD and department coordinator queries are always filtered to their own department. A filter sent from the browser cannot override this.
- **Students** reach only `/api/me/*`, and every query is tied to their own student record. They cannot open `/api/r/*`.
- **TPO module permissions** (view / create / edit / delete / publish per module) are checked on every request.
- **Locked data.** Locked attendance, results and room allocations cannot be edited until they are reopened, and reopening is logged.
- **Audit log.** Every create, update, delete, publish, login, failed login and export is logged with the data before and after.
- **Logins.** Five failed attempts lock an account for 15 minutes. Passwords are hashed with bcrypt and sessions use JWT.
- **Private data.** Internal company notes and passwords are never sent to the leadership or student portals.

---

## 4. Project layout

```
server/src
  index.js              routes + portal guards + scheduler (registration windows, scheduled messages)
  constants.js          roles, modules, statuses
  middleware/auth.js    JWT, portal guard, read-only rule, permissions, department scope
  models/               Mongoose schemas (system, academic, student, company, drive, process, comms)
  routes/
    resources.js        one generic, secured CRUD + export API for 23 resources
    tpo.js              workflow actions (publish, eligibility, rooms, attendance, results, offers, imports)
    analytics.js        dashboards, department/company analytics, schedule, 24 reports
    student.js          student portal API (/api/me)
    system.js           settings, users
    auth.js, files.js
  services/
    workflow.js         drive lifecycle, registration, publishResults(), selections, offers, placements
    eligibility.js      rule engine with plain-language reasons + dream-company rule
    operations.js       room allocation, attendance, QR check-in, corrections
    notify.js           portal / email / WhatsApp / SMS with templates, retries, scheduling
    stats.js, reports.js
  seed.js               demo data, created by running the real workflow

client/src
  App.jsx               all 56 page routes and the three menus
  components/           DataTable, ResourceDrawer, form schema engine, ImportWizard, charts
  config/schemas.js     field definitions for every form
  pages/tpo|admin|student|shared
```

---

## 5. Things to configure before going live

- **Email:** Settings → Notifications → SMTP, then press **Send test**.
- **WhatsApp / SMS:** pick a provider and API key in Settings. Until then, messages are logged as *Simulated*. The provider call goes in `server/src/services/notify.js` (`senders.whatsapp`, `senders.sms`).
- **College name and logo:** Settings → General.
- **Your data:** Student master → **Import Excel** (template provided, with a preview of rejected rows before anything is saved), and Companies → **Import**.
- **File storage:** files go to `server/uploads` under unguessable file names. For large deployments, point `UPLOAD_DIR` at a mounted volume or switch `routes/files.js` to S3.
- **Secrets:** set a strong `JWT_SECRET` and serve the app over HTTPS.

## 6. Decisions made where the spec was open

- "Placement Coordinator" is split into a **TPO Placement Coordinator** (operational) and a **Department Placement Coordinator** (read-only, own department).
- The **dream-company rule** is off by default (Settings → Student rules). When on, a placed student can only apply to drives paying at least 1.5× their best offer. The multiplier can be changed.
- There is no drive-approval step and no company login. Drives publish directly, and the TPO enters all results.
- The app serves a single college. Students arrive through Excel import, and an ERP sync can be added later through the same import service.
