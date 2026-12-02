import runtime from '../../platform/runtime.js';
import access from '../../platform/access.js';
import db from './config/db.js';
import app from './app.js';
import { seed } from './seed.js';

access.signingKey();
seed();
runtime.listen(app, 'finance', Number(process.env.FINANCE_PORT || 5002), () => db.close());
