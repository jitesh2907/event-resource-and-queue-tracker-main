import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import app from './app.js';
import { runAutomationTick } from './scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Run background scheduler tick every 5 seconds in local/long-lived Node process
setInterval(() => {
  try {
    runAutomationTick();
  } catch (err) {
    console.error('[Scheduler] Error:', err);
  }
}, 5000);

// Serve built Vite frontend in production if dist/ exists
const distDir = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`LabPulse API server running on http://localhost:${PORT}`);
});
