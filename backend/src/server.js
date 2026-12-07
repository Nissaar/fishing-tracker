const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const session = require('express-session');
require('dotenv').config();

const { validateEnv } = require('./config/env');
validateEnv();

// Optional Sentry error reporting: off unless SENTRY_DSN is set (config/observability.js).
const observability = require('./config/observability');
observability.init();

const logger = require('./config/logger');
const passport = require('./config/passport');
const authRoutes = require('./routes/authRoutes');
const fishingRoutes = require('./routes/fishingRoutes');
const publicRoutes = require('./routes/publicRoutes');
const adminRoutes = require('./routes/adminRoutes');
const logsRoutes = require('./routes/logsRoutes');
const contactRoutes = require('./routes/contactRoutes');
const eventsRoutes = require('./routes/eventsRoutes');
const { runMigrations } = require('./config/migrate');

const app = express();
const PORT = process.env.PORT || 5000;

// The API sits behind the frontend's nginx (after Cloudflare and Traefik).
// Trusting that one hop makes req.secure follow the X-Forwarded-Proto it
// forwards, which secure session cookies need. Rate limits identify
// visitors by CF-Connecting-IP instead (see rateLimiters.js).
app.set('trust proxy', 1);

app.use(helmet());
app.use(cors({
  // env.js refuses to start in production without CORS_ORIGIN
  origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : '*',
  credentials: true
}));

// Use Winston logger stream for Morgan
app.use(morgan('combined', { stream: logger.stream }));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Only used to hold the OAuth `state` value during Google sign-in, so it is
// mounted on those routes alone; API auth is by JWT in the Authorization
// header, never a cookie. MemoryStore is fine for the single backend instance
// this runs as. The prefix covers /api/auth/google/callback too.
app.use('/api/auth/google', session({
  secret: process.env.SESSION_SECRET || 'dev-session-secret-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 10 * 60 * 1000 // long enough to finish a Google sign-in
  }
}));

app.use(passport.initialize());

// Public routes (no authentication needed)
app.use('/api/public', publicRoutes);
app.use('/api/contact', contactRoutes);

// Protected routes
app.use('/api/auth', authRoutes);
app.use('/api/fishing', fishingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/logs', logsRoutes);
app.use('/api/events', eventsRoutes);

const pool = require('./config/database');

// Also served under /api, the only prefix Traefik routes to the backend in
// production; /health there is answered by the frontend's index.html
app.get(['/health', '/api/health'], async (req, res) => {
  try {
    // Verify database connectivity
    await pool.query('SELECT 1');
    res.json({ status: 'OK', timestamp: new Date().toISOString(), database: 'connected' });
  } catch (error) {
    logger.error('Health check failed:', error.message);
    res.status(503).json({ status: 'ERROR', timestamp: new Date().toISOString(), database: 'disconnected' });
  }
});

// Report the errors the routes pass on, then fall through to the handler below.
observability.attachErrorHandler(app);

app.use((err, req, res, next) => {
  logger.error(`${err.message}`, { 
    stack: err.stack, 
    url: req.url, 
    method: req.method,
    ip: req.ip
  });
  res.status(500).json({ error: 'Something went wrong!' });
});

// Apply pending database migrations, then start the server.
// A migration failure is logged but does not stop the API from serving.
runMigrations()
  .catch((err) => logger.error(`Database migration failed: ${err.message}`, { stack: err.stack }));

// Start server
const server = app.listen(PORT, '0.0.0.0', () => {
  logger.info(`Server running on port ${PORT}`);
  logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
});

// Handle server errors
server.on('error', (err) => {
  logger.error(`Server error: ${err.message}`);
  process.exit(1);
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  logger.error(`Uncaught Exception: ${err.message}`, { stack: err.stack });
  observability.reportFatal(err).finally(() => process.exit(1));
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  logger.error(`Unhandled Rejection: ${reason}`);
  observability.reportFatal(reason instanceof Error ? reason : new Error(String(reason))).finally(() => process.exit(1));
});