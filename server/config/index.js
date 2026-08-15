import 'dotenv/config';

export const DB_URL = process.env.TURSO_DATABASE_URL;
export const DB_TOKEN = process.env.TURSO_AUTH_TOKEN;
export const PORT = Number(process.env.PORT) || 4000;
export const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
export const JWT_SECRET = process.env.JWT_SECRET || 'insecure_dev_secret_change_me';
export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
export const DEV_MODE = process.env.DEV_MODE !== 'false';

export const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
export const GROQ_BASE_URL = process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1';
export const GROQ_STT_MODEL = process.env.GROQ_STT_MODEL || 'whisper-large-v3-turbo';
export const GROQ_LLM_MODEL = process.env.GROQ_LLM_MODEL || 'llama-3.3-70b-versatile';
export const GROQ_LLM_FALLBACK = process.env.GROQ_LLM_FALLBACK || 'llama-3.1-8b-instant';
export const CALL_DATA_RETENTION_HOURS = Number(process.env.CALL_DATA_RETENTION_HOURS) || 48;
export const CALL_TURN_LIMIT = Number(process.env.CALL_TURN_LIMIT) || 20;
