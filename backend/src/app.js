/**
 * Express application setup
 * -------------------------
 * Registers security middleware (Helmet, CORS, JSON body size limit),
 * mounts all Phase 1 + Phase 2 API routes under /api, and ends with
 * centralized 404 and error handling.
 */
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config/env');
const { notFoundHandler, errorHandler } = require('./middleware/errorMiddleware');
const { createRateLimiter } = require('./middleware/rateLimitMiddleware');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const appointmentRoutes = require('./routes/appointmentRoutes');
const prescriptionRoutes = require('./routes/prescriptionRoutes');
const inventoryRoutes = require('./routes/inventoryRoutes');
const orderRoutes = require('./routes/orderRoutes');
const consentRoutes = require('./routes/consentRoutes');
const adminRoutes = require('./routes/adminRoutes');
const patientExtrasRoutes = require('./routes/patientExtrasRoutes');
const careaiRoutes = require('./routes/careaiRoutes');
const emergencyRoutes = require('./routes/emergencyRoutes');

const app = express();

// Security HTTP headers
app.use(helmet());

// Strict CORS allowlist based on FRONTEND_URL
app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser tools (Postman, curl, Node tests) with no Origin header
      if (!origin) return callback(null, true);
      if (config.corsOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Parse JSON request bodies with a safe payload size limit
app.use(express.json({ limit: '50kb' }));

// Health check endpoint (returns no sensitive data)
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'CareLink backend is running',
    data: {
      status: 'ok',
      environment: config.nodeEnv,
      uptime_seconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});

// Rate limiters for auth & AI endpoints
const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 40, message: 'Too many authentication attempts. Please wait a few minutes.' });
const aiLimiter = createRateLimiter({ windowMs: 5 * 60 * 1000, max: 35, message: 'CareAI rate limit reached. Please try again in a moment.' });

// Phase 1 & Phase 2 routes
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api', userRoutes);
app.use('/api/appointments', appointmentRoutes);
app.use('/api/prescriptions', prescriptionRoutes);
app.use('/api', inventoryRoutes);
app.use('/api', orderRoutes);
app.use('/api/consent', consentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/patient', patientExtrasRoutes);
app.use('/api/careai', aiLimiter, careaiRoutes);
app.use('/api/emergency', emergencyRoutes);

// 404 & centralized error handler
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
