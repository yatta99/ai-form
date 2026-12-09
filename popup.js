const pageMain = document.getElementById('pageMain');
const pageSettings = document.getElementById('pageSettings');
const logArea = document.getElementById('logArea');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const proMode = document.getElementById('proMode');
const proCount = document.getElementById('proCount');

// --- NAVIGASI ---
document.getElementById('goSettings').addEventListener('click', () => {
  pageMain.classList.remove('active'); pageSettings.classList.add('active');
});
document.getElementById('goMain').addEventListener('click', () => {
  pageSettings.classList.remove('active'); pageMain.classList.add('active');
});

// --- FUNGSI LOG KE UI & STORAGE ---
function appendLog(msg) {
  const time = new Date().toLocaleTimeString('id-ID', { hour12: false });
  logArea.value += `[${time}] ${msg}\n`;
  logArea.scrollTop = logArea.scrollHeight;
  chrome.storage.local.set({ savedLog: logArea.value });
}

// --- LOAD STATE AWAL ---
async function loadState() {
  try {
    const data = await chrome.storage.local.get(['geminiKey', 'savedLog', 'proUsageDate', 'proUsageCount', 'useProMode']);
    
    if (data.geminiKey) document.getElementById('apiKey').value = data.geminiKey;
    if (data.savedLog) logArea.value = data.savedLog;

    const today = new Date().toISOString().split('T')[0];
    let count = data.proUsageCount || 0;
    let lastDate = data.proUsageDate || "";

    // Reset limit jika beda hari
    if (lastDate !== today) {
      count = 0;
      await chrome.storage.local.set({ proUsageDate: today, proUsageCount: 0 });
    }
    
    proCount.textContent = count;

    if (count >= 3) {
      proMode.disabled = true;
      proMode.checked = false;
      await chrome.storage.local.set({ useProMode: false });
    } else {
      proMode.checked = data.useProMode || false;
    }
  } catch (e) {
    appendLog("Gagal memuat state: " + e.message);
  }
}
loadState();

// --- SIMPAN API KEY ---
document.getElementById('saveSettings').addEventListener('click', async () => {
  try {
    const key = document.getElementById('apiKey').value.trim();
    await chrome.storage.local.set({ geminiKey: key });
    alert('API Key berhasil disimpan!');
    document.getElementById('goMain').click();
  } catch (e) {
    alert("Gagal menyimpan API Key: " + e.message);
  }
});

// --- CHECKBOX MODE PRO ---
proMode.addEventListener('change', async (e) => {
  const data = await chrome.storage.local.get(['proUsageCount']);
  const count = data.proUsageCount || 0;
  
  if (e.target.checked && count >= 3) {
    alert('Limit Mode Pro (3x/hari) sudah habis. Menggunakan Mode Flash.');
    proMode.checked = false;
    await chrome.storage.local.set({ useProMode: false });
  } else {
    await chrome.storage.local.set({ useProMode: e.target.checked });
  }
});

// --- TERIMA PESAN DARI CONTENT SCRIPT ---
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'log') appendLog(msg.text);
  if (msg.action === 'done') {
    startBtn.disabled = false;
    stopBtn.disabled = true;
    startBtn.textContent = 'Mulai';
  }
});

// --- KONTROL START ---
startBtn.addEventListener('click', async () => {
  // Kunci tombol agar tidak diklik 2x (mencegah crash)
  startBtn.disabled = true;
  startBtn.textContent = 'Memproses...';
  logArea.value = '';
  await chrome.storage.local.set({ savedLog: '' });

  try {
    const { geminiKey, useProMode, proUsageCount, proUsageDate } = await chrome.storage.local.get(['geminiKey', 'useProMode', 'proUsageCount', 'proUsageDate']);
    
    if (!geminiKey) throw new Error('API Key kosong. Buka menu Setelan.');

    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    
    if (!tab || !tab.url || !tab.url.includes('docs.google.com/forms')) {
      throw new Error('Buka halaman Google Form dulu!');
    }

    // Validasi Limit Pro
    let isPro = useProMode || false;
    if (isPro) {
      const today = new Date().toISOString().split('T')[0];
      const count = proUsageCount || 0;
      let newCount = (proUsageDate === today ? count : 0) + 1;
      
      await chrome.storage.local.set({ proUsageCount: newCount, proUsageDate: today });
      proCount.textContent = newCount;
      
      if (newCount >= 3) {
        proMode.disabled = true;
        proMode.checked = false;
        await chrome.storage.local.set({ useProMode: false });
      }
    }

    appendLog(`Memulai (${isPro ? 'Mode Pro' : 'Mode Flash'})...`);
    stopBtn.disabled = false;

    // KIRIM PESAN KE CONTENT SCRIPT (Bungkus dengan try-catch agar popup tidak crash)
    try {
      await chrome.tabs.sendMessage(tab.id, { 
        action: 'startFilling', 
        apiKey: geminiKey, 
        useProMode: isPro 
      });
    } catch (err) {
      throw new Error('Gagal terhubung ke halaman. TARIK KE BAWAH / REFRESH halaman form ini, lalu coba lagi.');
    }

  } catch (error) {
    // Jika error, tampilkan di log dan kembalikan tombol
    appendLog('ERROR: ' + error.message);
    startBtn.disabled = false;
    startBtn.textContent = 'Mulai';
    stopBtn.disabled = true;
  }
});

// --- KONTROL STOP ---
stopBtn.addEventListener('click', async () => {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tabs[0]) {
    try {
      await chrome.tabs.sendMessage(tabs[0].id, { action: 'stopFilling' });
      appendLog('Menghentikan paksa...');
    } catch(e) {
      appendLog('Proses dihentikan.');
    }
  }
  stopBtn.disabled = true;
  startBtn.disabled = false;
  startBtn.textContent = 'Mulai';
});

// --- SALIN LOG ---
document.getElementById('copyLogBtn').addEventListener('click', async () => {
  if (!logArea.value) return;
  try {
    await navigator.clipboard.writeText(logArea.value);
    const btn = document.getElementById('copyLogBtn');
    btn.textContent = 'Tersalin!';
    setTimeout(() => btn.textContent = 'Salin Log', 2000);
  } catch (err) { alert('Gagal menyalin.'); }
});