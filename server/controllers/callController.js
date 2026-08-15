import { db } from '../models/db.js';
import {
  startCall, runTurn, runTurnStream, endCall, listTranscript,
} from '../services/callService.js';

export async function callStart(req, res, next) {
  try {
    const { language, lat, lng, suggestedType, caller } = req.body || {};
    const out = await startCall({
      language,
      lat: lat ?? null,
      lng: lng ?? null,
      suggestedType,
      caller: caller && typeof caller === 'object' ? caller : null,
    });
    res.status(201).json(out);
  } catch (err) {
    next(err);
  }
}

export async function callTurn(req, res, next) {
  try {
    const { session_token, text, language, lat, lng, interrupted_message_id } = req.body || {};
    if (!session_token) return res.status(400).json({ error: 'session_token is required' });
    const out = await runTurn({
      sessionToken: session_token,
      text,
      language,
      lat,
      lng,
      audio: req.file
        ? { buffer: req.file.buffer, mimetype: req.file.mimetype || 'audio/webm' }
        : null,
      interruptedMessageId: interrupted_message_id,
    });
    if (out.status) return res.status(out.status).json({ error: out.error });
    res.json(out);
  } catch (err) {
    next(err);
  }
}

export async function callEnd(req, res, next) {
  try {
    const { session_token } = req.body || {};
    if (!session_token) return res.status(400).json({ error: 'session_token is required' });
    const out = await endCall({ sessionToken: session_token });
    if (out.status) return res.status(out.status).json({ error: out.error });
    res.json(out);
  } catch (err) {
    next(err);
  }
}

/**
 * Streaming turn endpoint (Prompt 6). Emits newline-delimited JSON over an
 * HTTP keep-alive response so the client can start speaking the AI's first
 * sentence before the rest of the reply has been generated (and can clear the
 * TTS queue instantly on barge-in by aborting the fetch).
 */
export async function callTurnStream(req, res) {
  const { session_token, text, language, lat, lng, interrupted_message_id } = req.body || {};
  if (!session_token) {
    res.status(400).json({ error: 'session_token is required' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  const send = (obj) => {
    if (res.writableEnded) return;
    try { res.write(`data: ${JSON.stringify(obj)}\n\n`); } catch { /* client may have hung up */ }
  };

  try {
    await runTurnStream({
      sessionToken: session_token,
      text,
      language,
      lat,
      lng,
      audio: req.file ? { buffer: req.file.buffer, mimetype: req.file.mimetype || 'audio/webm' } : null,
      interruptedMessageId: interrupted_message_id,
      send,
    });
  } catch (err) {
    send({ type: 'error', error: err.message || 'Internal error' });
  } finally {
    if (!res.writableEnded) res.end();
  }
}

export async function callTranscript(req, res, next) {
  try {
    const token = req.params.token || req.query.session_token;
    if (!token) return res.status(400).json({ error: 'session_token is required' });
    const session = await db.execute({ sql: 'SELECT id FROM call_sessions WHERE session_token = ?', args: [token] });
    if (!session.rows[0]) return res.status(404).json({ error: 'Call session not found' });
    const out = await listTranscript(Number(session.rows[0].id));
    res.json(out);
  } catch (err) {
    next(err);
  }
}