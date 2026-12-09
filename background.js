chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "askGemini") {
    askGemini(request.apiKey, request.questions, request.useProMode)
      .then(answers => sendResponse({ success: true, data: answers }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; 
  }
});

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchImageAsBase64(url) {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch (e) { return null; }
}

async function askGemini(apiKey, questions, useProMode) {
  // UPGRADE: Pilih model berdasarkan checkbox
  // PERBAIKAN: Menggunakan model yang tersedia (per 2026)
// PERBAIKAN: Menggunakan model Gemini 3 terbaru yang mendukung vision
// Mode Flash menggunakan gemini-3.5-flash (cepat & bisa analisis gambar)
// Mode Pro menggunakan gemini-3.1-pro-preview (lebih pintar untuk teks rumit)
const modelId = useProMode ? "gemini-3.1-pro-preview" : "gemini-3.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${apiKey}`;

  const prompt = `Kamu adalah asisten pengisi form otomatis yang sangat patuh, teliti, dan jenius.
Tugasmu: Isi SEMUA pertanyaan di bawah ini tanpa terkecuali.

ATURAN MUTLAK:
1. JIKA ADA GAMBAR: Kamu WAJIB menganalisis gambar tersebut untuk menemukan jawaban yang benar. Jangan menebak asal!
2. PERHATIKAN TEKS: Jika pertanyaan atau pilihan ganda menggunakan bahasa Arab/non-Latin, baca dengan teliti dan salin ejaannya dengan benar.
3. KAMU WAJIB MENJAWAB SEMUA PERTANYAAN SESUAI INDEXNYA. Jangan ada index yang terlewat!
4. text: isi "text". paragraph: isi "text" 1-2 kalimat.
5. radio/dropdown/scale: isi "choices" (array) dengan TEPAT SATU opsi.
6. checkbox: isi "choices" (array) dengan satu/lebih opsi.
7. Jika tidak tahu, KARANG jawaban wajar. Jangan kosong!

Daftar pertanyaan (JSON): ${JSON.stringify(questions.map(q => ({ i: q.index, t: q.title, type: q.type, opt: q.options, hasImage: !!q.imageUrl })))}

Balas hanya dengan JSON murni sesuai schema.`;

  const parts = [{ text: prompt }];

  for (const q of questions) {
    if (q.imageUrl) {
      const base64Data = await fetchImageAsBase64(q.imageUrl);
      if (base64Data) {
        parts.push({ inlineData: { mimeType: "image/jpeg", data: base64Data } });
      }
    }
  }

  const bodyPayload = {
    contents: [{ parts: parts }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          answers: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                index: { type: "INTEGER" },
                text: { type: "STRING" },
                choices: { type: "ARRAY", items: { type: "STRING" } }
              },
              required: ["index"]
            }
          }
        },
        required: ["answers"]
      }
    }
  };

  let maxRetries = 4;
  let attempt = 0;
  let lastError = "";

  while (attempt < maxRetries) {
    attempt++;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload)
      });

      if (!response.ok) {
        let errText = await response.text();
        try {
          const errJson = JSON.parse(errText);
          errText = errJson.error?.message || errText;
        } catch(e) {}
        
        if (response.status === 503 || response.status === 429) {
          lastError = `Server sibuk (${response.status}). Mencoba ulang (${attempt}/${maxRetries})...`;
          chrome.runtime.sendMessage({ action: 'log', text: lastError }).catch(()=>{});
          await sleep(3000 * attempt); 
          continue; 
        }
        throw new Error(`API Error ${response.status}: ${errText}`);
      }

      const data = await response.json();
      const textResponse = data.candidates[0].content.parts[0].text;
      return JSON.parse(textResponse).answers;

    } catch (error) {
      lastError = error.message;
      if (attempt < maxRetries) {
        chrome.runtime.sendMessage({ action: 'log', text: `Gagal koneksi. Mencoba ulang (${attempt}/${maxRetries})...` }).catch(()=>{});
      }
      await sleep(3000);
    }
  }
  throw new Error(`Gagal setelah ${maxRetries} percobaan: ${lastError}`);
}