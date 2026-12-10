import documentsRoutes from './routes/documents';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import authRoutes from './routes/auth';
import rightsRoutes from './routes/rights';
import casesRoutes from './routes/cases';
import aiRoutes from './routes/ai';
import legalSourcesRoutes from './routes/legalSources';
import { errorHandler } from './middleware/errorHandler';
import profileRoutes from './routes/profile';
import notificationsRoutes from './routes/notifications';

const app = express();

// Trust the nginx reverse proxy so express-rate-limit can correctly
// identify client IPs from X-Forwarded-For headers.
app.set('trust proxy', 1);

// Security Middleware
app.use(helmet());
app.use(cors({
  origin: process.env.NODE_ENV === 'production'
    ? 'https://app.urimaikaavalan.gov.in'
    : '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// Rate Limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
});

app.use('/api/', limiter);

app.use(express.json({ limit: '1mb' }));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/rights', rightsRoutes);
app.use('/api/cases', casesRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/documents', documentsRoutes);
app.use('/api/legal-sources', legalSourcesRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/notifications', notificationsRoutes);
// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Centralized error handler
app.use(errorHandler);

export default app;