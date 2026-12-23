# Employee Hub – Employee Management System

A full HR web app: employee records, role-based logins, attendance, leave, payroll with PDF payslips, documents, reports, exit management, asset tracking and an activity log.

Live demo: https://employee-management-system-6xeq.onrender.com

## Features

**People & access**
- Four roles: **Admin**, **HR**, **Manager**, **Employee**. Each person sees only what their role allows (an employee sees only their own data; a manager sees their team).
- Employee logins with hashed passwords (bcrypt), set by HR or the admin
- Departments you can add, rename and delete, with a department head; each employee can have a reporting manager

**Daily work**
- Attendance: check in / check out, a monthly calendar for each person, a team grid for managers and HR, and HR corrections
- Leave: apply, cancel, approve or reject (manager or HR), leave balances (casual, sick, earned, unpaid), weekends and holidays not counted
- Email notifications for leave and resignation decisions (SMTP; logged when email is not set up)
- Holiday calendar and announcements

**Pay & records**
- Payroll: monthly payslips with salary breakup (basic, HRA, special) and deductions (PF, professional tax, TDS estimate, unpaid leave), downloadable as PDF
- Document upload (ID proof, offer letter, certificates…): PDF / JPG / PNG up to 2 MB, file type checked
- Reports: attendance and leave reports as Excel or PDF, plus the employee list as Excel

**Exit & assets**
- Exit management: resignation → manager approval → department clearance (IT, Finance, HR, Admin) → asset return → final settlement → relieving letter and experience certificate (PDF)
- Asset tracking: laptops, ID cards and more, with assign / return history

**Admin**
- Role-aware dashboard: headcount, present today, on leave today, pending requests, announcements, holidays
- Activity log of who changed what and when

## Tech Stack
- Backend: Node.js, Express, Mongoose
- Database: MongoDB (MongoDB Atlas in production)
- Views: EJS + Bootstrap 5 (dark "midnight navy" theme)
- Libraries: bcryptjs, cookie-session, exceljs, pdfkit, multer, nodemailer

## How to Run the Project
1. Clone the repository
2. Install dependencies: `npm install`
3. Copy `Backend/.env.example` to `Backend/.env` and fill in your values (MongoDB URL, admin email and password, session secret)
4. Start the server: `npm start`
5. Open `http://localhost:3100` and sign in with the admin email and password from `.env`
6. Add employees, give them a role and a login password, and they can sign in too

## Purpose
Built to practise full-stack web development: authentication, role-based access, file uploads, PDF and Excel generation, and multi-step workflows.
