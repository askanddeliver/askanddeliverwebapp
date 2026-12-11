import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

import { connectDatabase } from './config/database';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import healthRoutes from './routes/health';
import userRoutes from './routes/users';
import clientRoutes from './routes/clients';
import projectRoutes from './routes/projects';
import taskTypeRoutes from './routes/taskTypes';
import timeEntryRoutes from './routes/timeEntries';
import reportRoutes from './routes/reports';
import projectTaskRoutes from './routes/projectTasks';
import todoRoutes from './routes/todo';
import timeBlockRoutes from './routes/timeBlocks';
import exportRoutes from './routes/export';
import lineItemRoutes from './routes/lineItems';
import filterPresetRoutes from './routes/filterPresets';
import portfolioRoutes from './routes/portfolio';
import portfolioPitchRoutes from './routes/portfolioPitches';
import uploadRoutes from './routes/uploads';
import leadRoutes from './routes/leads';
import intakeFormRoutes from './routes/intakeForms';
import siteConfigRoutes from './routes/siteConfig';
import memberRoutes from './routes/member';
import portalRoutes from './routes/portal';
import projectMessageRoutes from './routes/projectMessages';
import projectAssetRoutes from './routes/projectAssets';
import projectDocumentRoutes from './routes/projectDocuments';
import projectTaskSuggestionRoutes from './routes/projectTaskSuggestions';
import dashboardRoutes from './routes/dashboard';
import insightRoutes from './routes/insights';
import invoiceRoutes from './routes/invoices';
import proposalRoutes from './routes/proposals';
import expenseRoutes from './routes/expenses';
import webhookRoutes from './routes/webhooks';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
const allowedOrigins = process.env.NODE_ENV === 'production'
  ? (process.env.CLIENT_URL || '').split(',').map(u => u.trim()).filter(Boolean)
  : ['http://localhost:5173', 'http://127.0.0.1:5173'];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      console.warn(`CORS blocked origin: ${origin}`);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}));
app.use(morgan('dev'));
// Stripe webhooks require raw body for signature verification — must run before express.json()
app.use('/api/webhooks/stripe', express.raw({ type: 'application/json' }), webhookRoutes);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/health', healthRoutes);
app.use('/api/users', userRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/task-types', taskTypeRoutes);
app.use('/api/time-entries', timeEntryRoutes);
app.use('/api/project-tasks', projectTaskRoutes);
app.use('/api/todo', todoRoutes);
app.use('/api/time-blocks', timeBlockRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/export', exportRoutes);
app.use('/api/line-items', lineItemRoutes);
app.use('/api/filter-presets', filterPresetRoutes);
app.use('/api/portfolio', portfolioRoutes);
app.use('/api/portfolio-pitches', portfolioPitchRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/leads', leadRoutes);
app.use('/api/intake-forms', intakeFormRoutes);
app.use('/api/site-config', siteConfigRoutes);
app.use('/api/member', memberRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/insights', insightRoutes);
app.use('/api/projects/:projectId/messages', projectMessageRoutes);
app.use('/api/projects/:projectId/assets', projectAssetRoutes);
app.use('/api/projects/:projectId/documents', projectDocumentRoutes);
app.use('/api/projects/:projectId/task-suggestions', projectTaskSuggestionRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/proposals', proposalRoutes);
app.use('/api/expenses', expenseRoutes);

// Legacy: local uploads no longer used — files are stored in Cloudinary

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

// Start server
const startServer = async () => {
  try {
    // Connect to MongoDB
    await connectDatabase();
    
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
      console.log(`API available at http://localhost:${PORT}/api`);
      console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();

export default app;
