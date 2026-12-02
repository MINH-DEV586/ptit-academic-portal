import { pathToFileURL } from 'node:url';
import db, { initDB } from './config/db.js';

export function seed() {
  initDB();
  db.exec('BEGIN IMMEDIATE');
  try {
    const insertTuition = db.prepare(`
      INSERT INTO tuition_fees (studentId, semester, totalAmount, dueDate, status)
      VALUES (?, ?, ?, ?, ?) ON CONFLICT(studentId, semester) DO NOTHING
    `);
    const first = insertTuition.run('SV2022001', '2023-2024 HK1', 15000000, '2023-10-15', 'PARTIAL');
    if (first.changes) {
      db.prepare(`
        INSERT INTO payments (tuitionFeeId, amountPaid, paymentDate, transactionRef)
        VALUES (?, ?, ?, ?)
      `).run(first.lastInsertRowid, 5000000, '2023-09-20T08:30:00Z', 'DEMO-SV2022001-HK1');
    }
    insertTuition.run('SV2022001', '2023-2024 HK2', 15000000, '2024-03-15', 'UNPAID');
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) seed();
