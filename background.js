chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "askGemini") {
    askGemini(request.apiKey, request.questions)
      .then(answers => sendResponse({ success: true, data: answers }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; 
  }
});

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function askGemini(apiKey, questions) {
  const modelId = "gemini-3.5-flash-lite"; 
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${apiKey}`;

  const prompt = `Kamu adalah asisten pengisi form otomatis yang sangat patuh.
Tugasmu: Isi SEMUA pertanyaan di bawah ini tanpa terkecuali. Jangan pernah mengosongkan jawaban.
Daftar pertanyaan (JSON): ${JSON.stringify(questions.map(q => ({ i: q.index, t: q.title, type: q.type, opt: q.options })))}
ATURAN MUTLAK:
1. KAMU WAJIB MENJAWAB SEMUA PERTANYAAN SESUAI INDEXNYA.
2. text: isi "text". paragraph: isi "text" 1-2 kalimat.
3. radio/dropdown/scale: isi "choices" (array) dengan TEPAT SATU opsi.
4. checkbox: isi "choices" (array) dengan satu/lebih opsi.
5. Jika tidak tahu, KARANG jawaban wajar. Jangan kosong!
Balas hanya dengan JSON murni.`;

  const bodyPayload = {
    contents: [{ parts: [{ text: prompt }] }],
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
          // Kirim log ke popup jika sedang retry
          chrome.runtime.sendMessage({ action: 'log', text: lastError });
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
        chrome.runtime.sendMessage({ action: 'log', text: `Gagal koneksi. Mencoba ulang (${attempt}/${maxRetries})...` });
      }
      await sleep(3000);
    }
  }
  throw new Error(`Gagal setelah ${maxRetries} percobaan: ${lastError}`);
}