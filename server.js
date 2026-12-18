const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'saved_projects');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

app.use(cors());
app.use(express.json({ limit: '50mb' }));

// वैकल्पिक API Key सुरक्षा
const API_KEY = process.env.LDR_API_KEY || '';
function checkAuth(req, res, next) {
  if (!API_KEY) return next();
  const auth = req.headers.authorization || '';
  if (auth !== `Bearer ${API_KEY}`) {
    return res.status(401).json({ error: 'अनधिकृत अनुरोध (Invalid API Key)' });
  }
  next();
}

function safeProjectFile(projectId) {
  const cleanId = String(projectId || 'ldr-default-project').replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(DATA_DIR, `${cleanId}.json`);
}

// 1. सीन सेव करने का रूट
app.post('/api/scenes/save', checkAuth, (req, res) => {
  try {
    const { projectId, scenes } = req.body || {};
    if (!Array.isArray(scenes)) {
      return res.status(400).json({ error: 'scenes डेटा सही नहीं है।' });
    }
    const filePath = safeProjectFile(projectId);
    fs.writeFileSync(filePath, JSON.stringify({ projectId, updatedAt: new Date().toISOString(), scenes }, null, 2), 'utf8');
    res.json({ ok: true, message: `प्रोजेक्ट "${projectId}" के ${scenes.length} सीन सर्वर पर सेव हो गए।` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. सीन लोड करने का रूट
app.post('/api/scenes/load', checkAuth, (req, res) => {
  try {
    const { projectId } = req.body || {};
    const filePath = safeProjectFile(projectId);
    if (!fs.existsSync(filePath)) {
      return res.json({ scenes: [] });
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const data = JSON.parse(raw);
    res.json({ scenes: data.scenes || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. AI Lip-Sync API रूट (अपने AI Lip-Sync इंजन / Wav2Lip / SadTalker / API से जोड़ें)
app.post('/api/lipsync', checkAuth, async (req, res) => {
  try {
    const { projectId, image, character, dialogue, voice, format } = req.body || {};
    if (!image || !dialogue) {
      return res.status(400).json({ error: 'image और dialogue आवश्यक हैं।' });
    }

    // यदि बाहरी AI Lip-Sync वर्कर URL सेट है तो उस पर भेजें:
    const externalWorkerUrl = process.env.AI_LIPSYNC_WORKER_URL || '';
    if (externalWorkerUrl) {
      const workerResp = await fetch(externalWorkerUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, image, character, dialogue, voice, format })
      });
      if (!workerResp.ok) {
        const txt = await workerResp.text();
        return res.status(502).send(`AI Worker त्रुटि: ${txt}`);
      }
      const buffer = Buffer.from(await workerResp.arrayBuffer());
      res.setHeader('Content-Type', workerResp.headers.get('content-type') || 'video/webm');
      return res.send(buffer);
    }

    return res.status(501).send('AI_LIPSYNC_WORKER_URL सेट नहीं है। लाइव ऐप के अंदर इन-बिल्ट लिप-सिंक सीधे बिना सर्वर के भी काम करता है।');
  } catch (err) {
    res.status(500).send(err.message);
  }
});

app.get('/', (req, res) => {
  res.send('LDR Story Drama Server चालू है।');
});

app.listen(PORT, () => {
  console.log(`LDR Server running on port ${PORT}`);
});
