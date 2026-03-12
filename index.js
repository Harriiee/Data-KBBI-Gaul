import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

let dictionaryData = {};

// Penyeragaman teks untuk pencarian akurat
function normalizeText(text) {
  if (!text) return '';
  return text.toString().toLowerCase().trim();
}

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
        console.log(`📖 Lexa by Anna sedang memproses: ${file}...`);
        const raw = fs.readFileSync(filePath, 'utf-8');
        const jsonData = JSON.parse(raw);

        for (const wordKey in jsonData) {
          const entryRoot = jsonData[wordKey];
          const normKey = normalizeText(wordKey);

          let definitions = [];
          let types = [];

          // 1. Logika Deep-Parsing KBBI (Membongkar submakna & deskripsi)
          if (entryRoot.data && Array.isArray(entryRoot.data.entri)) {
            entryRoot.data.entri.forEach(e => {
              if (Array.isArray(e.makna)) {
                e.makna.forEach(m => {
                  // Tambah dari submakna (Format Array di JSON kamu)
                  if (Array.isArray(m.submakna)) {
                    definitions.push(...m.submakna);
                  }
                  // Tambah dari deskripsi (Format String)
                  if (m.deskripsi && m.deskripsi !== "-") {
                    definitions.push(m.deskripsi);
                  }

                  // Ambil Kelas Kata (Nomina, Verba, dll) untuk Filter UI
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

          // 2. Logika Tambahan untuk Slang & Format Simple
          const fallbackDef = entryRoot.definisi || entryRoot.definition || entryRoot.arti;
          if (fallbackDef) {
            if (Array.isArray(fallbackDef)) definitions.push(...fallbackDef);
            else definitions.push(fallbackDef);
          }
          const fallbackType = entryRoot.type || entryRoot.jenis_kata || (file.includes('slang') ? 'Slang' : null);
          if (fallbackType) types.push(fallbackType);

          // 3. Simpan & Merge (Prinsip Menambah)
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
              // Jika kata dobel di file berbeda, kita tambah definisinya, bukan ditimpa
              tempStorage[normKey].definitions = [...new Set([...tempStorage[normKey].definitions, ...cleanDefs])];
              tempStorage[normKey].types = [...new Set([...tempStorage[normKey].types, ...cleanTypes])];
            }
          }
        }
      }
    });

    dictionaryData = tempStorage;
    console.log(`✅ LEXA ENGINE READY: ${totalCounter.toLocaleString()} KATA UNIK BERHASIL DIIMPOR.`);
  } catch (err) {
    console.error("❌ Anna menemukan error saat loading:", err);
  }
};

// --- ENDPOINTS ---

// Search dengan dukungan Filter Tipe dari UI
app.get('/api/search', (req, res) => {
  const q = normalizeText(req.query.q);
  const typeFilter = req.query.type;

  let keys = Object.keys(dictionaryData);

  if (q) {
    keys = keys.filter(key => key.startsWith(q));
  }

  if (typeFilter && typeFilter !== 'Semua Tipe') {
    keys = keys.filter(key =>
      dictionaryData[key].types.some(t => t.toLowerCase() === typeFilter.toLowerCase())
    );
  }

  const results = keys.slice(0, 20).map(key => dictionaryData[key].word);
  res.json(results);
});

// Detail Kata
app.get('/api/kamus/:kata', (req, res) => {
  const target = normalizeText(req.params.kata);
  const result = dictionaryData[target];
  if (result) res.json({ success: true, data: result });
  else res.status(404).json({ success: false, message: "Kata tidak ditemukan." });
});

// Statistik untuk Footer
app.get('/api/stats', (req, res) => {
  res.json({ success: true, count: Object.keys(dictionaryData).length });
});

loadDictionary();
app.listen(PORT, () => console.log(`🚀 Lexa Server by Anna Aktif di http://localhost:${PORT}`));