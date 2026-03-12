import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();

// Railway menyediakan PORT secara dinamis, jika lokal gunakan 5000
const PORT = process.env.PORT || 5000;

// --- 1. CONFIGURATION CORS (PENTING!) ---
app.use(cors({
  origin: '*', // Izinkan semua untuk tahap development, atau ganti ke URL Netlify-mu
  methods: ['GET', 'POST'],
  credentials: true
}));
app.use(express.json());

let dictionaryData = {};

function normalizeText(text) {
  if (!text) return '';
  return text.toString().toLowerCase().trim();
}

// --- 2. ENGINE LOAD DATABASE ---
const loadDictionary = () => {
  try {
    const dataDir = path.join(__dirname, 'database_json');
    const files = [
      'kbbi_v_part1.json',
      'kbbi_v_part2.json',
      'kbbi_v_part3.json',
      'kbbi_v_part4.json',
      'slang_words.json'
    ];

    let tempStorage = {};
    let totalCounter = 0;

    files.forEach(file => {
      const filePath = path.join(dataDir, file);
      if (fs.existsSync(filePath)) {
        console.log(`📖 Lexa System memproses: ${file}...`);
        const raw = fs.readFileSync(filePath, 'utf-8');
        const jsonData = JSON.parse(raw);

        for (const wordKey in jsonData) {
          const entryRoot = jsonData[wordKey];
          const normKey = normalizeText(wordKey);

          let definitions = [];
          let types = [];

          if (entryRoot.data && Array.isArray(entryRoot.data.entri)) {
            entryRoot.data.entri.forEach(e => {
              if (Array.isArray(e.makna)) {
                e.makna.forEach(m => {
                  if (Array.isArray(m.submakna)) definitions.push(...m.submakna);
                  if (m.deskripsi && m.deskripsi !== "-") definitions.push(m.deskripsi);
                  if (Array.isArray(m.kelas)) {
                    m.kelas.forEach(k => {
                      if (k.nama) types.push(k.nama);
                      else if (k.kode) types.push(k.kode);
                    });
                  }
                });
              }
            });
          }

          const fallbackDef = entryRoot.definisi || entryRoot.definition || entryRoot.arti;
          if (fallbackDef) {
            if (Array.isArray(fallbackDef)) definitions.push(...fallbackDef);
            else definitions.push(fallbackDef);
          }
          
          const fallbackType = entryRoot.type || entryRoot.jenis_kata || (file.includes('slang') ? 'Slang' : null);
          if (fallbackType) types.push(fallbackType);

          if (definitions.length > 0) {
            const cleanDefs = [...new Set(definitions)];
            const cleanTypes = [...new Set(types)];

            if (!tempStorage[normKey]) {
              tempStorage[normKey] = {
                word: wordKey,
                definitions: cleanDefs,
                types: cleanTypes
              };
              totalCounter++;
            } else {
              tempStorage[normKey].definitions = [...new Set([...tempStorage[normKey].definitions, ...cleanDefs])];
              tempStorage[normKey].types = [...new Set([...tempStorage[normKey].types, ...cleanTypes])];
            }
          }
        }
      }
    });

    dictionaryData = tempStorage;
    console.log(`✅ LEXA ENGINE READY: ${totalCounter.toLocaleString()} KATA.`);
  } catch (err) {
    console.error("❌ Error saat loading database:", err);
  }
};

// --- 3. ENDPOINTS (OPTIMIZED FOR LIVE SEARCH) ---

// Endpoint Live Suggestion: Ketik 'a' muncul semua 'a...'
app.get('/api/search', (req, res) => {
  const q = normalizeText(req.query.q);
  if (!q) return res.json([]);

  // Mencari kata yang berawalan dari input 'q'
  const matches = Object.keys(dictionaryData)
    .filter(key => key.startsWith(q))
    .slice(0, 15) // Batasi 15 hasil agar hemat bandwidth & UI rapi
    .map(key => ({
      word: dictionaryData[key].word,
      type: dictionaryData[key].types[0] || 'Umum'
    }));

  res.json(matches);
});

// Detail Kata
app.get('/api/kamus/:kata', (req, res) => {
  const target = normalizeText(req.params.kata);
  const result = dictionaryData[target];
  if (result) {
    res.json({ success: true, data: result });
  } else {
    res.status(404).json({ success: false, message: "Kata tidak ditemukan." });
  }
});

// Statistik Engine
app.get('/api/stats', (req, res) => {
  res.json({ 
    success: true, 
    count: Object.keys(dictionaryData).length,
    status: "Active",
    operator: "Anna" 
  });
});

// Health Check untuk Railway
app.get('/', (req, res) => res.send("Lexa Engine Backend is Running Online."));

loadDictionary();
app.listen(PORT, '0.0.0.0', () => console.log(`🚀 Server Aktif pada Port ${PORT}`));